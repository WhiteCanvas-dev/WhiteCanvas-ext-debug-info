// debug-info: 不具合の報告のときに貼り付けてもらう情報を、メディアの右クリックからまとめて出す（T378）。
//
// 出す文字は、そのまま人に渡すものなので、個人のものが分かる情報は入れない:
//   ファイル名・フォルダのパス・ソースの名前・タグ・メモ・評価・検索に打った語・AI のプロンプト・
//   ffprobe の tags（題名・撮影場所・作成したアプリの名前が入ることがある）と format.filename。
// 入れるのは、原因の切り分けに要る数字と種類だけ（版・記録した解像度・実際の映像の大きさ・サムネイルの大きさ・表示の種類・設定）。
// 項目を足すときは、まず「人に渡してよい情報か」を確かめる。
//
// 報告の文字は英語の決まった形にする（表示言語に関係なく、受け取った側が同じ形で読めるように）。画面の文言は locales で訳す。

var ACTION_HOOK = 'debug-info:show';
/** 記録した解像度とサムネイルの絵の比が、これより大きく違えば食い違いとして知らせる */
var ASPECT_TOLERANCE = 0.03;

function t(key, params) { return app.i18n.t(key, params); }

/** 失敗しても報告全体は出す。失敗した所は理由を 1 行にして残す */
function attempt(fn) {
  try { return { ok: true, value: fn() }; } catch (e) { return { ok: false, error: String(e && e.message ? e.message : e) }; }
}

function extOf(filename) {
  var name = String(filename || '');
  var dot = name.lastIndexOf('.');
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toLowerCase() : '';
}

function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }

function aspect(w, h) {
  w = num(w); h = num(h);
  return w && h ? w / h : null;
}

function fmtAspect(a) { return a === null ? 'n/a' : a.toFixed(4); }

/** "30000/1001" → 29.97。割れないものは元の文字 */
function fmtRate(raw) {
  if (!raw || raw === '0/0') return 'n/a';
  var parts = String(raw).split('/');
  if (parts.length === 2 && Number(parts[1]) > 0) return (Number(parts[0]) / Number(parts[1])).toFixed(3) + ' (' + raw + ')';
  return String(raw);
}

/** 映像の回転（度）。新しい ffprobe は side_data_list の rotation、古い作りのファイルは tags.rotate。tags はこの値だけ読む */
function rotationOf(stream) {
  var list = stream.side_data_list;
  if (Array.isArray(list)) {
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].rotation !== undefined && list[i].rotation !== null) return Number(list[i].rotation);
    }
  }
  if (stream.tags && stream.tags.rotate !== undefined) return Number(stream.tags.rotate);
  return 0;
}

/** ffprobe の結果から、人に渡してよい項目だけを取り出す（tags・filename は読まない） */
function pickProbe(info) {
  var out = { format: null, streams: [] };
  var f = info && info.format;
  if (f) {
    out.format = {
      name: f.format_name || null,
      durationSec: f.duration !== undefined ? Number(f.duration) : null,
      bitRate: f.bit_rate !== undefined ? Number(f.bit_rate) : null,
      startTime: f.start_time !== undefined ? Number(f.start_time) : null,
      streamCount: f.nb_streams !== undefined ? Number(f.nb_streams) : null,
    };
  }
  var streams = (info && info.streams) || [];
  for (var i = 0; i < streams.length; i++) {
    var s = streams[i];
    if (s.codec_type === 'video') {
      out.streams.push({
        type: 'video',
        codec: s.codec_name || null,
        profile: s.profile || null,
        width: num(s.width),
        height: num(s.height),
        codedWidth: num(s.coded_width),
        codedHeight: num(s.coded_height),
        sar: s.sample_aspect_ratio || null,
        dar: s.display_aspect_ratio || null,
        rotation: rotationOf(s),
        pixFmt: s.pix_fmt || null,
        fieldOrder: s.field_order || null,
        rFrameRate: s.r_frame_rate || null,
        avgFrameRate: s.avg_frame_rate || null,
        hasBFrames: num(s.has_b_frames),
        frames: s.nb_frames !== undefined ? Number(s.nb_frames) : null,
        durationSec: s.duration !== undefined ? Number(s.duration) : null,
        startTime: s.start_time !== undefined ? Number(s.start_time) : null,
        attachedPic: !!(s.disposition && s.disposition.attached_pic),
      });
    } else if (s.codec_type === 'audio') {
      out.streams.push({
        type: 'audio',
        codec: s.codec_name || null,
        channels: num(s.channels),
        sampleRate: s.sample_rate !== undefined ? Number(s.sample_rate) : null,
        durationSec: s.duration !== undefined ? Number(s.duration) : null,
      });
    } else {
      out.streams.push({ type: String(s.codec_type || 'unknown'), codec: s.codec_name || null });
    }
  }
  return out;
}

function probeVideo(mediaId) {
  var file = app.media.getFilePath(mediaId);
  if (!file || !file.path) throw new Error('file not available');
  var result = app.ffmpeg.exec(
    ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', file.path],
    { binary: 'ffprobe', timeout_ms: 30000 }
  );
  if (!result || result.exit_code !== 0) throw new Error('ffprobe exit ' + (result ? result.exit_code : '?'));
  return pickProbe(JSON.parse(result.stdout));
}

/** 表示上の映像の大きさ（SAR と回転を当てたあと）。再生・サムネイルはこの形で出る */
function displaySize(v) {
  var w = v.width, h = v.height;
  if (!w || !h) return null;
  var sar = String(v.sar || '').split(':');
  if (sar.length === 2 && Number(sar[0]) > 0 && Number(sar[1]) > 0) w = Math.round(w * Number(sar[0]) / Number(sar[1]));
  var rot = ((Math.round(v.rotation || 0) % 360) + 360) % 360;
  return rot === 90 || rot === 270 ? { width: h, height: w } : { width: w, height: h };
}

/**
 * 右クリックしたセルの中で、サムネイルの絵がどう見えているか（本体が Hook の payload の cell で渡す。一覧のセルから開いたときだけ）。
 * 枠いっぱい（cover）は、はみ出た分が切れる。全体を収める（contain）は、切れずに余白が出る
 */
function cellView(cell) {
  if (!cell || !(cell.width > 0) || !(cell.height > 0) || !(cell.imageWidth > 0) || !(cell.imageHeight > 0)) return null;
  var fit = cell.fit === 'contain' ? 'contain' : 'cover';
  var sx = cell.width / cell.imageWidth, sy = cell.height / cell.imageHeight;
  var scale = fit === 'contain' ? Math.min(sx, sy) : Math.max(sx, sy);
  var drawnW = cell.imageWidth * scale, drawnH = cell.imageHeight * scale;
  var visW = Math.min(1, cell.width / drawnW), visH = Math.min(1, cell.height / drawnH);
  var cropped = [];
  if (visW < 0.995) cropped.push('left/right');
  if (visH < 0.995) cropped.push('top/bottom');
  return {
    width: Math.round(cell.width),
    height: Math.round(cell.height),
    imageWidth: cell.imageWidth,
    imageHeight: cell.imageHeight,
    fit: fit,
    visible: visW * visH,
    visibleWidth: visW,
    visibleHeight: visH,
    cropped: cropped,
    // 全体を収めるときの余白（片側。px）
    marginX: Math.max(0, Math.round((cell.width - drawnW) / 2)),
    marginY: Math.max(0, Math.round((cell.height - drawnH) / 2)),
  };
}

function pct(v) { return (v * 100).toFixed(1) + '%'; }

/** 集めた情報（data）。報告の文字はここから作る。回帰はこの値を見る */
function collect(mediaId, cell) {
  var data = { env: null, tab: null, cell: cellView(cell), media: null, thumb: null, probe: null, image: null, checks: [], errors: [] };
  function run(label, fn) {
    var r = attempt(fn);
    if (!r.ok) data.errors.push(label + ': ' + r.error);
    return r.ok ? r.value : null;
  }

  data.env = run('env', function () { return app.env.info(); });

  var tab = run('tab', function () { return app.tabs.getActive(); });
  if (tab) {
    // 検索に打った語・ピルの中身・タブの名前は入れない（何を探しているかが分かる）。あるかどうかだけ
    data.tab = {
      view: tab.view || null,
      sort: tab.sort || null,
      skinId: tab.skinId || null,
      hasQuery: !!(tab.query && String(tab.query).length > 0),
      filterCount: Array.isArray(tab.filters) ? tab.filters.length : 0,
    };
  }

  var item = run('media', function () { return app.media.get(mediaId); });
  if (item) {
    data.media = {
      type: item.media_type,
      ext: extOf(item.filename),
      fileSize: num(item.file_size),
      width: num(item.width),
      height: num(item.height),
      durationMs: num(item.duration_ms),
      isVirtual: !!item.is_virtual,
      thumbStatus: item.thumb_status || null,
      thumbNote: item.thumb_note || null,
    };
  }

  data.thumb = run('thumb', function () { return app.thumb.getInfo(mediaId); });

  if (item && item.media_type === 'video' && !item.is_virtual) {
    data.probe = run('ffprobe', function () { return probeVideo(mediaId); });
  } else if (item && item.media_type === 'image' && !item.is_virtual) {
    data.image = run('image', function () {
      var exif = app.image.readExif(mediaId);
      if (!exif) return null;
      // EXIF の中身は向き（Orientation）だけ読む（撮影場所・機種・日時などが入っているので、ほかは出さない）
      var tags = exif.exif || {};
      return {
        width: num(exif.width),
        height: num(exif.height),
        format: exif.format || null,
        colorSpace: exif.colorSpace || null,
        bitDepth: exif.bitDepth !== undefined ? exif.bitDepth : null,
        hasAlpha: exif.hasAlpha !== undefined ? exif.hasAlpha : null,
        orientation: tags.Orientation !== undefined ? tags.Orientation : null,
      };
    });
  }

  data.checks = buildChecks(data);
  return data;
}

/** 記録・実物・サムネイルの比を突き合わせる（今回の報告のような「見切れる」の切り分けに使う） */
function buildChecks(data) {
  var checks = [];
  var rec = data.media ? aspect(data.media.width, data.media.height) : null;
  var th = data.thumb && data.thumb.s && data.thumb.s.exists ? aspect(data.thumb.s.width, data.thumb.s.height) : null;
  var actual = null;
  if (data.probe) {
    for (var i = 0; i < data.probe.streams.length; i++) {
      var v = data.probe.streams[i];
      if (v.type === 'video' && !v.attachedPic) {
        var d = displaySize(v);
        if (d) actual = aspect(d.width, d.height);
        break;
      }
    }
  } else if (data.image) {
    actual = aspect(data.image.width, data.image.height);
  }
  function compare(name, a, b) {
    if (a === null || b === null) { checks.push({ name: name, result: 'n/a' }); return; }
    var diff = Math.abs(a - b) / b;
    checks.push({ name: name, result: diff > ASPECT_TOLERANCE ? 'MISMATCH' : 'ok', a: a, b: b });
  }
  compare('record vs thumbnail', rec, th);
  compare('record vs actual', rec, actual);
  compare('thumbnail vs actual', th, actual);
  return checks;
}

function kv(lines, key, value) {
  lines.push('  ' + key + ': ' + (value === null || value === undefined || value === '' ? 'n/a' : String(value)));
}

function size(w, h) { return w && h ? w + 'x' + h : 'n/a'; }

/** 報告の文字（英語の決まった形） */
function formatReport(data) {
  var L = [];
  L.push('=== WhiteCanvas debug info ===');

  L.push('[app]');
  var env = data.env;
  if (env) {
    kv(L, 'version', env.appVersion + (env.debugBuild ? ' (debug build)' : ''));
    kv(L, 'os', env.os ? env.os.name + ' ' + env.os.arch : null);
    kv(L, 'locale', env.locale);
  } else {
    kv(L, 'version', null);
  }

  L.push('[view]');
  if (data.tab) {
    var view = data.tab.view || {};
    kv(L, 'mode', view.mode);
    kv(L, 'gridColumns', view.gridColumns);
    kv(L, 'mosaicColumns', view.mosaicColumns);
    kv(L, 'rowHeight', view.rowHeight);
    kv(L, 'gap', view.gap);
    kv(L, 'skin', data.tab.skinId || '(default)');
    kv(L, 'sort', data.tab.sort ? data.tab.sort.key + ' ' + data.tab.sort.dir : null);
    kv(L, 'searching', (data.tab.hasQuery ? 'text' : 'no text') + ', ' + data.tab.filterCount + ' filter(s)');
  } else {
    kv(L, 'mode', 'n/a (not a media tab)');
  }

  L.push('[cell]');
  var c = data.cell;
  if (c) {
    kv(L, 'size', size(c.width, c.height) + ', aspect ' + fmtAspect(aspect(c.width, c.height)));
    kv(L, 'image', size(c.imageWidth, c.imageHeight) + ', aspect ' + fmtAspect(aspect(c.imageWidth, c.imageHeight)));
    kv(L, 'fit', c.fit);
    kv(L, 'visible', pct(c.visible) + ' (width ' + pct(c.visibleWidth) + ', height ' + pct(c.visibleHeight) + ')');
    kv(L, 'cropped', c.cropped.length > 0 ? c.cropped.join(', ') : 'none');
    if (c.fit === 'contain') kv(L, 'margin', 'x ' + c.marginX + 'px, y ' + c.marginY + 'px');
  } else {
    kv(L, 'size', 'n/a (not opened from a list cell)');
  }

  L.push('[media record]');
  var m = data.media;
  if (m) {
    kv(L, 'type', m.type + (m.isVirtual ? ' (inside archive)' : ''));
    kv(L, 'extension', m.ext);
    kv(L, 'fileSize', m.fileSize);
    kv(L, 'size', size(m.width, m.height));
    kv(L, 'aspect', fmtAspect(aspect(m.width, m.height)));
    kv(L, 'durationMs', m.durationMs);
  } else {
    kv(L, 'type', null);
  }

  L.push('[thumbnail]');
  var th = data.thumb;
  if (th) {
    kv(L, 'status', th.status + (th.note ? ' (' + th.note + ')' : ''));
    kv(L, 'type', th.type);
    kv(L, 'builtSize', th.builtSize);
    kv(L, 'builtQuality', th.builtQuality);
    kv(L, 'timeMs', th.timeMs);
    ['s', 'l'].forEach(function (k) {
      var f = th[k];
      if (f && f.exists) {
        kv(L, k, size(f.width, f.height) + ', aspect ' + fmtAspect(aspect(f.width, f.height)) + ', ' + f.bytes + ' bytes');
      } else {
        kv(L, k, 'not generated');
      }
    });
  } else {
    kv(L, 'status', null);
  }

  if (data.probe) {
    L.push('[file: ffprobe]');
    var f = data.probe.format;
    if (f) {
      kv(L, 'container', f.name);
      kv(L, 'durationSec', f.durationSec);
      kv(L, 'bitRate', f.bitRate);
      kv(L, 'startTime', f.startTime);
    }
    data.probe.streams.forEach(function (s, i) {
      if (s.type === 'video') {
        var d = displaySize(s);
        L.push('  stream ' + i + ': video' + (s.attachedPic ? ' (attached picture)' : ''));
        kv(L, '  codec', s.codec + (s.profile ? ' (' + s.profile + ')' : ''));
        kv(L, '  size', size(s.width, s.height));
        kv(L, '  codedSize', size(s.codedWidth, s.codedHeight));
        kv(L, '  sar', s.sar);
        kv(L, '  dar', s.dar);
        kv(L, '  rotation', s.rotation);
        kv(L, '  displaySize', d ? size(d.width, d.height) + ', aspect ' + fmtAspect(aspect(d.width, d.height)) : null);
        kv(L, '  pixFmt', s.pixFmt);
        kv(L, '  fieldOrder', s.fieldOrder);
        kv(L, '  frameRate', fmtRate(s.rFrameRate));
        kv(L, '  avgFrameRate', fmtRate(s.avgFrameRate));
        kv(L, '  hasBFrames', s.hasBFrames);
        kv(L, '  frames', s.frames);
        kv(L, '  durationSec', s.durationSec);
        kv(L, '  startTime', s.startTime);
      } else if (s.type === 'audio') {
        L.push('  stream ' + i + ': audio');
        kv(L, '  codec', s.codec);
        kv(L, '  channels', s.channels);
        kv(L, '  sampleRate', s.sampleRate);
        kv(L, '  durationSec', s.durationSec);
      } else {
        L.push('  stream ' + i + ': ' + s.type + (s.codec ? ' (' + s.codec + ')' : ''));
      }
    });
  }

  if (data.image) {
    L.push('[file: image]');
    kv(L, 'format', data.image.format);
    kv(L, 'size', size(data.image.width, data.image.height));
    kv(L, 'colorSpace', data.image.colorSpace);
    kv(L, 'bitDepth', data.image.bitDepth);
    kv(L, 'hasAlpha', data.image.hasAlpha);
    kv(L, 'orientation', data.image.orientation);
  }

  L.push('[checks]');
  data.checks.forEach(function (c) {
    kv(L, c.name, c.result === 'n/a' ? 'n/a' : c.result + ' (' + fmtAspect(c.a) + ' / ' + fmtAspect(c.b) + ')');
  });

  if (env) {
    L.push('[settings]');
    var cfg = env.config || {};
    Object.keys(cfg).forEach(function (k) { kv(L, k, cfg[k] === null ? 'none' : cfg[k]); });

    L.push('[extensions]');
    (env.extensions || []).forEach(function (e) {
      L.push('  ' + e.id + ' ' + e.version + (e.enabled ? '' : ' (disabled)'));
    });
  }

  if (data.errors.length > 0) {
    L.push('[errors]');
    data.errors.forEach(function (e) { L.push('  ' + e); });
  }
  return L.join('\n');
}

function build(mediaId, cell) {
  if (!mediaId) throw new Error('mediaId が必要です');
  var data = collect(mediaId, cell);
  return { data: data, text: formatReport(data) };
}

app.hooks.register('app-started', function () {
  if (app.runtime && app.runtime.isWorker && app.runtime.isWorker()) return;
  app.ui.addContextMenuItem({
    label: t('debugInfo.menu.show'),
    actionHook: ACTION_HOOK,
    sortOrder: 900,
  });
});

app.hooks.register(ACTION_HOOK, function (payload) {
  var mediaId = payload && payload.mediaId;
  if (!mediaId) return;
  var report = build(mediaId, payload.cell);
  app.ui.showModal({
    page: 'report',
    title: t('debugInfo.modal.title'),
    // 絵はページがサムネイルを読んで描く（セルの形と収め方は cell から）。絵そのものはここを通らない
    params: { text: report.text, mediaId: mediaId, cell: report.data.cell },
    width: 920,
    height: 620,
  });
});

// 回帰と、ほかの Extension から同じ報告を作りたいときの口
app.ext.provide('debugInfo.build', function (params) {
  return build(params && params.mediaId, params && params.cell);
});
