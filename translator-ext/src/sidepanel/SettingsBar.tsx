import { useState } from "react";
import type { Settings } from "./types";

interface Props {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
}

export function SettingsBar({ settings, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState(settings.backend);
  if (!open) {
    return (
      <button className="settings-toggle" onClick={() => setOpen(true)}>
        ⚙ Settings
      </button>
    );
  }
  return (
    <div className="settings">
      <label>
        <input
          type="checkbox"
          checked={settings.enabled}
          onChange={(e) => onChange({ enabled: e.target.checked })}
        />{" "}
        Capture translate.google.com
      </label>
      <label>
        Backend URL
        <input
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onBlur={() => onChange({ backend: url.trim().replace(/\/+$/, "") })}
        />
      </label>
      <label>
        Engine
        <select
          value={settings.engine}
          onChange={(e) => onChange({ engine: e.target.value as Settings["engine"] })}
        >
          <option value="libretranslate">LibreTranslate</option>
          <option value="google-gtx">Google</option>
        </select>
      </label>
      <button className="settings-toggle" onClick={() => setOpen(false)}>
        Close
      </button>
    </div>
  );
}
