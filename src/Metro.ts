import { Format } from './Format';
import { Trips } from './Trips';
import { Drive } from './Drive';

export const Metro = (() => {
  /** @type {'proportional'|'even'|'smart'} */
  let metroMode = 'proportional';

  let metroZoom = 1;

  let metroPan = 0;

  let metroVScrollPaused = false;

  /** Minimum horizontal pixel span between two waypoints before a distance label is drawn. */
  const MIN_LABEL_WIDTH_PX = 24;

  /** Metres within which the vertical metro shows "● here" instead of a distance for a waypoint. */
  const WAYPOINT_HERE_THRESHOLD = 50;

  /** Pixels from the top of the vertical metro scroll box to keep the position marker below when auto-scrolling. */
  const METRO_V_SCROLL_OFFSET_PX = 32;

  /**
   * Collapse unnamed intermediate waypoints and compute all visual layout data
   * needed by the metro builders for the given spacing mode.
   *
   * Only named waypoints and the two endpoints are "visible"; segments between
   * adjacent visible waypoints are merged so unnamed stops are truly invisible.
   *
   * Returns null when fewer than 2 visible waypoints are found (degenerate trip).
   *
   * @param {'proportional'|'even'|'smart'} mode
   * @param {Waypoint[]} wps
   * @param {number[]}   segDists — per-segment distances from SegData
   * @returns {{ visIdx: number[], visWps: Waypoint[], numVisible: number,
   *             collSegDists: number[], collCumDist: number[],
   *             fractions: number[] } | null}
   */
  function computeMetroLayout(mode, wps, segDists, info = null) {
    const n      = wps.length;
    const visIdx = wps.reduce((acc, wp, i) => {
      if (wp.name || i === 0 || i === n - 1) acc.push(i);
      return acc;
    }, []);
    const visWps = visIdx.map(i => wps[i]);
    const numVisible     = visWps.length;
    if (numVisible < 2) return null;

    // Collapsed segment distances: sum original segments between adjacent visible wps
    const collSegDists = [];
    for (let vi = 0; vi < numVisible - 1; vi++) {
      let dist = 0;
      for (let oi = visIdx[vi]; oi < visIdx[vi + 1]; oi++) dist += segDists[oi];
      collSegDists.push(dist);
    }
    const collTotalDist = collSegDists.reduce((s, d) => s + d, 0);

    // Cumulative normalised distances [0 … 1] — proportional baseline
    const collCumDistNorm = [0];
    for (let vi = 0; vi < numVisible - 1; vi++) {
      collCumDistNorm.push(collCumDistNorm[vi] + (collTotalDist > 0 ? collSegDists[vi] / collTotalDist : 1 / (numVisible - 1)));
    }

    // Cumulative distances (metres) to each visible waypoint
    const collCumDist = collCumDistNorm.map(f => f * collTotalDist);

    // Visual fractions for the selected spacing mode
    let fractions;
    if (mode === 'proportional') {
      fractions = collCumDistNorm;
    } else if (mode === 'even') {
      fractions = collCumDistNorm.map((_, vi) => vi / (numVisible - 1));
    } else if (mode === 'smart') {
      // 'smart': power-scale so max/min visual ratio ≤ 2
      const nonZero = collSegDists.filter(d => d > 0);
      if (nonZero.length === 0) {
        fractions = collCumDistNorm.map((_, vi) => vi / (numVisible - 1));
      } else {
        const dMin  = Math.min(...nonZero);
        const dMax  = Math.max(...collSegDists);
        const ratio = dMax / dMin;
        let scaled;
        if (ratio <= 2) {
          scaled = collSegDists.slice();
        } else {
          const alpha = Math.log(2) / Math.log(ratio);
          scaled = collSegDists.map(d => d > 0 ? Math.pow(d, alpha) : 0);
        }
        const total = scaled.reduce((s, d) => s + d, 0);
        const fracs = [0];
        for (let i = 0; i < scaled.length; i++) {
          fracs.push(fracs[i] + scaled[i] / total);
        }
        fractions = fracs;
      }
    } else {
      throw new Error(`Invalid metro mode: ${mode}`);
    }

    function computeProgressFrac(posInfo) {
      if (!posInfo) return null;
      if (mode === 'proportional') {
        return posInfo.totalDist > 0 ? posInfo.distAlong / posInfo.totalDist : 0;
      }
      let vi = 0;
      while (vi < numVisible - 2 && collCumDist[vi + 1] <= posInfo.distAlong) vi++;
      const segLen = collCumDist[vi + 1] - collCumDist[vi];
      const t = segLen > 0 ? Math.min(1, (posInfo.distAlong - collCumDist[vi]) / segLen) : 0;
      return fractions[vi] + (fractions[vi + 1] - fractions[vi]) * t;
    }

    const progressFrac = computeProgressFrac(info);

    return { visIdx, visWps, numVisible, collSegDists, collCumDist, fractions, progressFrac };
  }

  function metroLabel(name) {
    return name.length > 12 ? name.slice(0, 11) + '…' : name;
  }

  function buildMetroLineSvg(layout, positionInfo, { svgWidth = 280, endLabelWidth = 80, zoom = 1, pan = 0 } = {}) {
    const { visIdx, visWps, numVisible: nv, collSegDists, collCumDist, fractions, progressFrac } = layout;

    // ── Layout constants ───────────────────────────────────────
    const SVG_W   = svgWidth;
    const PAD_H   = 14;
    const PAD_R   = Math.max(PAD_H, Math.ceil((endLabelWidth + 12) / Math.SQRT2 + 2));
    const TRACK_W = SVG_W - PAD_H - PAD_R;
    const TRACK_Y = 80;
    const DOT_R   = 7 * (1 + (zoom - 1) / 8);
    const SVG_H   = 106;  // total SVG height
    const DIST_LABEL_Y = TRACK_Y + 7 + 13; // y for inter-segment distance labels
    const zoomX = x => PAD_H + (x - PAD_H) * zoom - pan * TRACK_W;

    // Has a visible waypoint been passed?
    function isPassed(vi) {
      return positionInfo !== null && collCumDist[vi] <= positionInfo.distAlong + Drive.WAYPOINT_PROXIMITY_THRESHOLD;
    }

    // ── Build SVG ─────────────────────────────────────────────
    const NS   = 'http://www.w3.org/2000/svg';

    function el(tag, attrs, text?) {
      const e = document.createElementNS(NS, tag);
      Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
      if (text !== undefined) e.textContent = text;
      return e;
    }

    const svg = el('svg', {
      width: '100%', viewBox: `0 0 ${SVG_W} ${SVG_H}`,
      'data-track-start': PAD_H, 'data-track-width': TRACK_W,
      style: 'display:block; overflow:visible',
    });

    // ── Background track ──
    svg.appendChild(el('line', {
      x1: zoomX(PAD_H), y1: TRACK_Y, x2: zoomX(PAD_H + TRACK_W), y2: TRACK_Y,
      stroke: '#cbd5e1', 'stroke-width': 5, 'stroke-linecap': 'round',
    }));

    // ── Completed portion ──
    if (progressFrac !== null) {
      svg.appendChild(el('line', {
        x1: zoomX(PAD_H), y1: TRACK_Y,
        x2: zoomX(PAD_H + TRACK_W * progressFrac), y2: TRACK_Y,
        stroke: '#2563eb', 'stroke-width': 5, 'stroke-linecap': 'round',
      }));
    }

    // ── Inter-segment distance labels ──
    // Shows the combined distance of each collapsed segment.
    for (let vi = 0; vi < nv - 1; vi++) {
      const x1 = zoomX(PAD_H + TRACK_W * fractions[vi]);
      const x2 = zoomX(PAD_H + TRACK_W * fractions[vi + 1]);
      const mx = (x1 + x2) / 2;
      // Only draw if there's reasonable horizontal room
      if (x2 - x1 > MIN_LABEL_WIDTH_PX) {
        svg.appendChild(el('text', {
          x: mx, y: DIST_LABEL_Y + 2,
          'text-anchor': 'middle', 'font-size': 8,
          fill: '#94a3b8', 'font-family': 'system-ui,sans-serif',
        }, Format.fmtDist(collSegDists[vi])));
      }
    }

    // ── Waypoint dots + labels (only visible / named waypoints) ──
    fractions.forEach((frac, vi) => {
      const cx     = zoomX(PAD_H + TRACK_W * frac);
      const passed = isPassed(vi);

      // Dot
      svg.appendChild(el('circle', {
        cx, cy: TRACK_Y, r: DOT_R,
        fill:         passed ? '#93c5fd' : '#fff',
        stroke:       passed ? '#2563eb' : '#94a3b8',
        'stroke-width': 2.5,
      }));

      // The bottom-left corner of each label touches the top of its dot.
      if (visWps[vi].name) {
        const labelY = TRACK_Y - DOT_R;
        const label  = metroLabel(visWps[vi].name);

        svg.appendChild(el('text', {
          x: cx, y: labelY,
          transform: `rotate(-45 ${cx} ${labelY})`,
          'text-anchor': 'start', 'dominant-baseline': 'text-after-edge', 'font-size': 9.5,
          fill: passed ? '#2563eb' : '#64748b',
          'font-weight': passed ? '600' : '400',
          'font-family': 'system-ui,sans-serif',
        }, label));
      }
    });

    // ── Position indicator (filled circle + blinking ring) ──
    if (progressFrac !== null) {
      const px = zoomX(PAD_H + TRACK_W * progressFrac);

      // Ring
      svg.appendChild(el('circle', {
        cx: px, cy: TRACK_Y, r: DOT_R + 5,
        fill: 'none', stroke: '#f59e0b', 'stroke-width': 2, opacity: 0.5,
      }));

      // Filled dot
      svg.appendChild(el('circle', {
        cx: px, cy: TRACK_Y, r: DOT_R - 1,
        fill: '#f59e0b', stroke: '#fff', 'stroke-width': 2,
      }));

      // Small "you are here" label
      /*
      svg.appendChild(el('text', {
        x: px, y: TRACK_Y - DOT_R - 9,
        'text-anchor': 'middle', 'font-size': 8.5,
        fill: '#b45309', 'font-weight': '600',
        'font-family': 'system-ui,sans-serif',
      }, '▼ you'));
      */
    }

    return svg;
  }

  /**
   * Renders an SVG "metro-line" style progress strip into #metro-line-container.
   *
   * @param {Trip}          trip
   * @param {PathPositionInfo|null} info     — null if no GPS fix yet
   * @param {SegData}       segData
   */
  function renderMetroLine(trip, info, segData) {
    const $container = $('#metro-line-container');

    if (!trip || trip.waypoints.length < 2) {
      $container.empty();
      return;
    }

    const layout = computeMetroLayout(metroMode, trip.waypoints, segData.segDists, info);
    if (!layout) { $container.empty(); return; }

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    context.font = '600 9.5px system-ui, sans-serif';
    const lastName = layout.visWps[layout.visWps.length - 1].name;
    const endLabelWidth = lastName ? context.measureText(metroLabel(lastName)).width : 0;
    const container = $container[0];
    const width = container.clientWidth;
    const height = container.clientHeight - 8;
    const svgWidth = Drive.driveFullscreen && width > 0 && height > 0
      ? Math.max(280, 106 * width / height)
      : 280;

    $container.empty().append(buildMetroLineSvg(layout, info, {
      svgWidth, endLabelWidth, zoom: metroZoom, pan: metroPan,
    }));
    $container.toggleClass('metro-zoomed', metroZoom > 1);
  }

  function setMetroZoom(zoom, oldAnchor, newAnchor = oldAnchor) {
    const nextZoom = Math.max(1, Math.min(5, zoom));
    metroPan = Math.max(0, Math.min(nextZoom - 1,
      (metroPan + oldAnchor) * nextZoom / metroZoom - newAnchor));
    metroZoom = nextZoom;
  }

  function panMetro(delta) {
    metroPan = Math.max(0, Math.min(metroZoom - 1, metroPan - delta));
  }

  function initMetroGestures(container) {
    const pointers = new Map();
    const anchor = clientX => {
      const svg = container.querySelector('svg');
      const rect = svg.getBoundingClientRect();
      const svgX = (clientX - rect.left) / rect.width * svg.viewBox.baseVal.width;
      return (svgX - Number(svg.getAttribute('data-track-start'))) /
        Number(svg.getAttribute('data-track-width'));
    };
    const redraw = () => {
      if (!Drive.driveState) return;
      const trip = Trips.trips.find(t => t.id === Drive.driveState.tripId);
      renderMetroLine(trip, Drive.driveState.lastPositionInfo, Drive.driveState.segData);
    };
    container.addEventListener('wheel', event => {
      if (!Drive.driveState || !container.querySelector('svg')) return;
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? container.clientHeight : 1);
      setMetroZoom(metroZoom * Math.exp(-delta * 0.002), anchor(event.clientX));
      redraw();
    }, { passive: false });
    container.addEventListener('pointerdown', event => {
      if (!Drive.driveState || !container.querySelector('svg') || (event.pointerType === 'mouse' && event.button !== 0)) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      container.setPointerCapture(event.pointerId);
    });
    container.addEventListener('pointermove', event => {
      if (!pointers.has(event.pointerId)) return;
      const before = [...pointers.values()];
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const after = [...pointers.values()];
      if (before.length === 1) {
        panMetro(anchor(after[0].x) - anchor(before[0].x));
      } else if (before.length === 2) {
        const distance = points => Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y);
        const previousDistance = distance(before);
        if (previousDistance > 0) {
          setMetroZoom(metroZoom * distance(after) / previousDistance,
            anchor((before[0].x + before[1].x) / 2),
            anchor((after[0].x + after[1].x) / 2));
        }
      }
      redraw();
    });
    const endPointer = event => pointers.delete(event.pointerId);
    container.addEventListener('pointerup', endPointer);
    container.addEventListener('pointercancel', endPointer);
    container.addEventListener('lostpointercapture', endPointer);
  }

  function refreshMetroLine() {
    if (!Drive.driveState) return;
    const trip = Trips.trips.find(t => t.id === Drive.driveState.tripId);
    renderMetroLine(trip, Drive.driveState.lastPositionInfo, Drive.driveState.segData);
    renderMetroVertical(trip, Drive.driveState.lastPositionInfo, Drive.driveState.segData);
  }

  /**
   * Build and return the vertical metro SVG element (track, waypoint dots,
   * position marker) for the given pre-computed layout and (optional) position info.
   * Pure DOM function – no jQuery dependency.
   *
   * @param {object}                layout       — result of computeMetroLayout
   * @param {PathPositionInfo|null} positionInfo — null if no GPS fix yet
   * @returns {{ svg: SVGElement, dotY: number[], SVG_H: number, posY: number|null,
   *             collCumDist: number[], visIdx: number[], visWps: Waypoint[] }}
   */
  function buildMetroVerticalSvg(layout, positionInfo) {
    const { visIdx, visWps, numVisible: nv, collCumDist, fractions, progressFrac } = layout;


    // ── Layout constants ───────────────────────────────────────
    // SVG_W must match the CSS .mv-info-div { left: 36px } value.
    const SVG_W   = 36;   // width of the SVG track column (px)
    const TRACK_X = 18;   // x of the vertical track centre within the SVG
    const PAD_V   = 24;   // vertical padding at top and bottom (px)
    const DOT_R   = 7;    // radius of waypoint dots
    const STEP_PX = 52;   // pixels per waypoint slot in even-spacing mode

    const TRACK_H = (nv - 1) * STEP_PX;
    const SVG_H   = PAD_V + TRACK_H + PAD_V;

    const dotY = fractions.map(f => PAD_V + f * TRACK_H);

    const posY = progressFrac !== null ? PAD_V + progressFrac * TRACK_H : null;

    // Has visible waypoint vi been passed?
    function isPassed(vi) {
      return positionInfo !== null && collCumDist[vi] <= positionInfo.distAlong + Drive.WAYPOINT_PROXIMITY_THRESHOLD;
    }

    // ── Build SVG ─────────────────────────────────────────────
    const NS = 'http://www.w3.org/2000/svg';

    function el(tag, attrs, text?) {
      const e = document.createElementNS(NS, tag);
      Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
      if (text !== undefined) e.textContent = text;
      return e;
    }

    const svg = el('svg', {
      width:  SVG_W,
      height: SVG_H,
      style:  'display:block; position:absolute; top:0; left:0; overflow:visible;',
    });

    // Background track
    svg.appendChild(el('line', {
      x1: TRACK_X, y1: PAD_V,
      x2: TRACK_X, y2: PAD_V + TRACK_H,
      stroke: '#cbd5e1', 'stroke-width': 4, 'stroke-linecap': 'round',
    }));

    // Completed portion
    if (posY !== null) {
      svg.appendChild(el('line', {
        x1: TRACK_X, y1: PAD_V,
        x2: TRACK_X, y2: posY,
        stroke: '#2563eb', 'stroke-width': 4, 'stroke-linecap': 'round',
      }));
    }

    // Waypoint dots (only visible / named waypoints – unnamed stops are hidden)
    visWps.forEach((wp, vi) => {
      const cy     = dotY[vi];
      const passed = isPassed(vi);

      svg.appendChild(el('circle', {
        cx: TRACK_X, cy, r: DOT_R,
        fill:           passed ? '#93c5fd' : '#fff',
        stroke:         passed ? '#2563eb' : '#94a3b8',
        'stroke-width': 2.5,
      }));
    });

    // Position marker – ring + filled dot (same style as horizontal metro)
    if (posY !== null) {
      svg.appendChild(el('circle', {
        cx: TRACK_X, cy: posY, r: DOT_R + 5,
        fill: 'none', stroke: '#f59e0b', 'stroke-width': 2, opacity: 0.5,
      }));
      svg.appendChild(el('circle', {
        cx: TRACK_X, cy: posY, r: DOT_R - 1,
        fill: '#f59e0b', stroke: '#fff', 'stroke-width': 2,
      }));
    }

    return { svg, dotY, SVG_H, posY, collCumDist, visIdx, visWps };
  }

  /**
   * Renders the vertical metro-line overview into #metro-v-inner.
   *
   * An SVG draws the vertical track, waypoint dots, and the position marker.
   * Waypoint text (name, distance, ETA, description) lives in HTML divs that
   * are absolutely positioned so their vertical centre aligns with the
   * corresponding dot in the SVG.
   *
   * Spacing follows the same proportional / even logic as the horizontal metro
   * (controlled by the shared metroMode flag):
   *   – proportional: dot y-positions mirror real inter-waypoint distances
   *   – even: dots are equally spaced regardless of distance
   *
   * @param {Trip}          trip
   * @param {PathPositionInfo|null} info     — null if no GPS fix yet
   * @param {SegData}       segData
   */
  function renderMetroVertical(trip, info, segData) {
    const $section = $('#metro-v-section');
    const $inner   = $('#metro-v-inner');

    if (!trip || trip.waypoints.length < 2) {
      $section.addClass('hidden');
      return;
    }

    const layout = computeMetroLayout(metroMode, trip.waypoints, segData.segDists, info);
    if (!layout) { $section.addClass('hidden'); return; }

    const { svg, dotY, SVG_H, posY, collCumDist, visIdx, visWps } = buildMetroVerticalSvg(layout, info);

    // ── Assemble: SVG + absolutely-positioned info divs ───────
    $inner.empty().css('height', SVG_H + 'px');
    $inner.append(svg);

    const n            = trip.waypoints.length;
    const routeSpeedMs = Drive.computeRouteSpeed();

    // Info div for each visible waypoint, centred on its dot.
    // visWps / visIdx are indexed by the visual index vi, matching dotY and collCumDist.
    visWps.forEach((wp, vi) => {
      const origIdx    = visIdx[vi];
      const isFirst    = origIdx === 0;
      const isLast     = origIdx === n - 1;
      const $div = $('<div class="mv-info-div">').css('top', dotY[vi] + 'px');
      const displayName = wp.name || (isFirst ? 'Start' : 'Destination');
      const $labelGroup = $('<div class="mv-label-group">');
      $labelGroup.append($('<span class="mv-name">').text(displayName));
      if (wp.desc) {
        $labelGroup.append($('<span class="mv-desc">').text(wp.desc));
      }
      $div.append($labelGroup);

      const $statGroup = $('<div class="mv-stat-group">');
      if (info) {
        const dist = collCumDist[vi] - info.distAlong;
        if (dist > WAYPOINT_HERE_THRESHOLD) {
          $statGroup.append($('<span class="mv-dist">').text('in ' + Format.fmtDist(dist)));
          if (routeSpeedMs !== null && routeSpeedMs > Drive.MIN_SPEED_FOR_ETA_MPS) {
            const etaStr = Format.fmtEta(dist / routeSpeedMs);
            if (etaStr) $statGroup.append($('<span class="mv-eta">').text('ETA: ' + etaStr));
          }
        } else if (dist > -WAYPOINT_HERE_THRESHOLD) {
          //$statGroup.append($('<span class="mv-dist here">').text('● here'));
        }
      } else {
        if (collCumDist[vi] > 0) {
          $statGroup.append($('<span class="mv-dist">').text(Format.fmtDist(collCumDist[vi]) + ' from start'));
        }
      }
      $div.append($statGroup);

      $inner.append($div);
    });

    // "You are here" label aligned to the position dot
    /*
    if (posY !== null) {
      $inner.append(
        $('<div class="mv-info-div">').css('top', posY + 'px')
          .append($('<span class="mv-you-label">').text('▶ you are here')),
      );
    }
    */

    $section.removeClass('hidden');

    // ── Auto-scroll: keep position marker near the top of the visible area ──
    if (posY !== null && !metroVScrollPaused) {
      const scrollEl = document.getElementById('metro-v-scroll');
      if (scrollEl) {
        scrollEl.scrollTop = Math.max(0, posY - METRO_V_SCROLL_OFFSET_PX);
      }
    }
  }

  return {
    get metroMode() { return metroMode; },
    set metroMode(value) { metroMode = value; },
    get metroZoom() { return metroZoom; },
    set metroZoom(value) { metroZoom = value; },
    get metroPan() { return metroPan; },
    set metroPan(value) { metroPan = value; },
    get metroVScrollPaused() { return metroVScrollPaused; },
    set metroVScrollPaused(value) { metroVScrollPaused = value; },
    computeMetroLayout,
    buildMetroLineSvg,
    renderMetroLine,
    initMetroGestures,
    refreshMetroLine,
    buildMetroVerticalSvg,
    renderMetroVertical,
  };
})();
