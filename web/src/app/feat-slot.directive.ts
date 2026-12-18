import { Directive, ElementRef, Inject, Input, OnDestroy, PLATFORM_ID, afterNextRender } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { featJsonRows, mountFeature, type FeatureConfig } from './core/feat';

/** A named mount point for remote feat web-components (the FeatureSlot pattern,
 * Angular shape): `<div langFeatSlot slotName="app-version"></div>`. The rows come
 * from /feat.json at runtime (deploy config — safe FEAT_* rows via serf). Browser-only:
 * on the SSR render the host stays empty (a version badge is not prerender content),
 * hydration runs the mount after the client takes over. Silent-fail by contract. */
@Directive({ selector: '[langFeatSlot]', standalone: true })
export class FeatSlotDirective implements OnDestroy {
  @Input({ required: true }) slotName!: string;

  private cancelled = false;

  constructor(
    host: ElementRef<HTMLElement>,
    @Inject(PLATFORM_ID) platformId: object,
  ) {
    if (!isPlatformBrowser(platformId)) return;
    const el = host.nativeElement;
    // afterNextRender, not ngOnInit: the DOM node must exist in the document before
    // appending feature elements into it
    afterNextRender(() => {
      featJsonRows().then((rows: FeatureConfig[]) => {
        if (this.cancelled) return;
        for (const row of rows) {
          if (row.slot === this.slotName) mountFeature(row, el).catch(() => {});
        }
      });
    });
  }

  ngOnDestroy(): void {
    this.cancelled = true;
  }
}
