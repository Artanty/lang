"""openapi feature (py, v1) — runtime OpenAPI spec from the host's route table.

Contract: back/spec/openapi.md. Mounted via the backend-slots loader
(FEAT_OPENAPI_SLOT=route); generates GET /openapi.json + GET /openapi/validate
on every request from current_app.url_map, so the spec cannot drift from the
routes that actually exist. py3.6-compatible, stdlib only (Flask itself is the
only import, provided by the host).

Documentation source: the view function's docstring — first line = summary,
rest = description. Optional directives (own lines):

    openapi-body: {"name": "x"}
    openapi-response 200: {"ok": true}

Undocumented routes are included with an auto-summary ("GET /x"), never hidden.
"""
import json
import re

from flask import Response, current_app

KIND = 'route'
DEFAULT_MOUNT = '/'

_SKIP_ENDPOINTS = ('static',)  # framework-internal rules
_SKIP_METHODS = ('HEAD', 'OPTIONS')
_DIRECTIVE_RE = re.compile(r'^\s*openapi-(body|response(?:\s+\d+)?|auth):\s*(.+?)\s*$')


def _parse_doc(doc):
    """Docstring -> {summary, description, body_example, responses, auth}."""
    out = {'summary': None, 'description': None, 'body_example': None, 'responses': {}, 'auth': None}
    if not doc:
        return out
    lines = [ln.rstrip() for ln in doc.strip().splitlines()]
    kept = []
    for ln in lines:
        m = _DIRECTIVE_RE.match(ln)
        if m and m.group(1) == 'body':
            out['body_example'] = _try_json(m.group(2))
        elif m and m.group(1) == 'auth':
            # openapi-auth: Authorization: Bearer {{api_token}}
            #   -> x-noy-auth {header, template}; template only, secrets live
            #      in consumer envs — NEVER real tokens here (spec is public).
            head, _, template = m.group(2).partition(':')
            head = head.strip()
            if head:
                out['auth'] = {'header': head, 'template': template.strip()}
        elif m:
            code = m.group(1).split()[-1]
            out['responses'][code] = _try_json(m.group(2))
        else:
            kept.append(ln)
    if kept and kept[0].strip():
        out['summary'] = kept[0].strip()
    rest = [ln for ln in kept[1:]]
    while rest and not rest[0].strip():
        rest.pop(0)
    if rest:
        out['description'] = '\n'.join(rest).strip()
    return out


def _try_json(text):
    try:
        return json.loads(text)
    except ValueError:
        return text


def _path_params(rule):
    """Flask /envs/<int:eid> -> [{name: 'eid'}] + OpenAPI path /envs/{eid}."""
    params = []
    openapi_path = rule.rule
    for m in re.finditer(r'<(?:[^:<>]+:)?([^<>]+)>', rule.rule):
        params.append({'name': m.group(1), 'in': 'path', 'required': True,
                       'schema': {'type': 'string'}})
        openapi_path = openapi_path.replace(m.group(0), '{%s}' % m.group(1))
    return openapi_path, params


def _iter_operations():
    """(method, openapi_path, params, parsed_doc) for every host route, sorted."""
    app = current_app._get_current_object()
    ops = []
    for rule in app.url_map.iter_rules():
        if rule.endpoint in _SKIP_ENDPOINTS or not rule.rule.startswith('/'):
            continue
        openapi_path, params = _path_params(rule)
        for method in sorted(rule.methods or ()):
            if method in _SKIP_METHODS:
                continue
            view = app.view_functions.get(rule.endpoint)
            ops.append((method, openapi_path, params, _parse_doc(getattr(view, '__doc__', None))))
    ops.sort(key=lambda op: (op[1], op[0]))
    return ops


def _operation(method, path, doc):
    op = {'summary': doc['summary'] or '%s %s' % (method, path)}
    if doc['description']:
        op['description'] = doc['description']
    if doc['body_example'] is not None and method not in ('GET', 'HEAD'):
        op['requestBody'] = {
            'content': {'application/json': {'example': doc['body_example']}},
        }
    if doc['auth']:
        op['x-noy-auth'] = doc['auth']
    responses = {}
    for code in sorted(doc['responses']):
        responses[code] = {
            'description': 'example response',
            'content': {'application/json': {'example': doc['responses'][code]}},
        }
    if not responses:
        responses['200'] = {'description': 'response'}
    op['responses'] = responses
    return op


def _build_spec():
    app = current_app._get_current_object()
    # hosts set app.config['OPENAPI_TITLE'] for a proper identity (the Flask
    # import name is often just "app"); js-node analog: app.set('openapi title')
    spec = {
        'openapi': '3.0.3',
        'info': {'title': app.config.get('OPENAPI_TITLE') or app.name or 'flask-app', 'version': '0'},
        'servers': [],
        'paths': {},
    }
    version_view = app.view_functions.get('version_json')
    if version_view is not None:
        doc = _parse_doc(getattr(version_view, '__doc__', None))
        match = re.search(r'\bv(?:ersion)?[\s:]*([0-9]+\.[0-9]+\.[0-9]+)', doc.get('description') or '')
        if not match:
            match = re.search(r'\b([0-9]+\.[0-9]+\.[0-9]+)\b', doc.get('summary') or '')
        if match:
            spec['info']['version'] = match.group(1)
    for method, openapi_path, params, doc in _iter_operations():
        entry = spec['paths'].setdefault(openapi_path, {})
        op = _operation(method, openapi_path, doc)
        if params:
            op['parameters'] = params
        entry[method.lower()] = op
    return spec


def openapi_json():
    """GET /openapi.json — the generated spec (fresh on every request)."""
    return Response(json.dumps(_build_spec(), indent=2), mimetype='application/json')


def openapi_validate():
    """GET /openapi/validate — documented/undocumented counts for api-data checks."""
    undocumented = []
    total = 0
    for method, openapi_path, _params, doc in _iter_operations():
        total += 1
        if not doc['summary']:
            undocumented.append({'method': method, 'path': openapi_path})
    return Response(json.dumps({
        'request': 'completed',
        'total': total,
        'documented': total - len(undocumented),
        'undocumented': undocumented,
    }), mimetype='application/json')


def register(app, settings):
    """backend-slots loader entry: KIND='route', mounts at settings['mount']."""
    mount = (settings.get('mount') or DEFAULT_MOUNT).rstrip('/')
    app.add_url_rule(mount + '/openapi.json', 'feat_openapi_json', openapi_json)
    app.add_url_rule(mount + '/openapi/validate', 'feat_openapi_validate', openapi_validate)
