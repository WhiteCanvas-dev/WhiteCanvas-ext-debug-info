// 報告の文字を見せて、利用者が確かめてからコピーするページ。文字は本体（plugins/main.js）が作って params で渡す。
// 開いたままもう一度開かれたら、読み込み直されずに params だけ届く
var textEl = document.getElementById('dbg-text');
var statusEl = document.getElementById('dbg-status');
var copyBtn = document.getElementById('dbg-copy');
var closeBtn = document.getElementById('dbg-close');
var canvas = document.getElementById('dbg-canvas');
var imageNote = document.getElementById('dbg-image-note');
var copyImageBtn = document.getElementById('dbg-copy-image');
var saveImageBtn = document.getElementById('dbg-save-image');
var levelBtns = Array.prototype.slice.call(document.querySelectorAll('[data-level]'));

// モザイクの粗さ（絵の長い辺を何個の升目にするか）。0 はモザイクなし。
// 強は、何が写っているかは分からず、絵の外周の黒い帯と切れ方だけが残る粗さ
var LEVELS = { strong: 12, weak: 32, none: 0 };
// 書き出す絵の長い辺（px）。画面には CSS で縮めて出す
var OUT_LONG_SIDE = 480;
// 書き出した絵は、アプリのカラーテーマに関係なく同じ色にする（受け取る側がいつも同じ見た目で読めるように）
var COLOR_BG = '#15171c';
var COLOR_MARGIN = '#2b2f38';
var COLOR_MARGIN_LINE = '#4a5060';
var COLOR_CELL = '#4da3ff';
var DIM_OUTSIDE = 'rgba(8, 9, 12, 0.72)';

var current = { mediaId: null, cell: null, img: null, level: 'strong' };

/**
 * セルの中での絵の置き方。枠いっぱい（cover）は絵がセルからはみ出て切れ、全体を収める（contain）はセルの中に余白が出る。
 * 返すのはセルの大きさを基準にした値（px）: 全体（セルと絵を合わせた範囲）・その中のセルの位置・絵の位置
 */
function layout(cell, iw, ih) {
  if (!cell) return { w: iw, h: ih, cell: null, img: { x: 0, y: 0, w: iw, h: ih } };
  var sx = cell.width / iw, sy = cell.height / ih;
  var s = cell.fit === 'contain' ? Math.min(sx, sy) : Math.max(sx, sy);
  var dw = iw * s, dh = ih * s;
  var w = Math.max(cell.width, dw), h = Math.max(cell.height, dh);
  return {
    w: w,
    h: h,
    cell: { x: (w - cell.width) / 2, y: (h - cell.height) / 2, w: cell.width, h: cell.height },
    img: { x: (w - dw) / 2, y: (h - dh) / 2, w: dw, h: dh },
  };
}

/** 絵を粗い升目にした小さな canvas（長い辺が blocks 個）。引き伸ばして描くとモザイクになる */
function mosaicSource(img, blocks) {
  var iw = img.naturalWidth, ih = img.naturalHeight;
  var k = blocks / Math.max(iw, ih);
  var tiny = document.createElement('canvas');
  tiny.width = Math.max(1, Math.round(iw * k));
  tiny.height = Math.max(1, Math.round(ih * k));
  var tctx = tiny.getContext('2d');
  tctx.imageSmoothingEnabled = true;
  tctx.imageSmoothingQuality = 'high';
  tctx.drawImage(img, 0, 0, tiny.width, tiny.height);
  return tiny;
}

function hatch(ctx) {
  var p = document.createElement('canvas');
  p.width = 8; p.height = 8;
  var pc = p.getContext('2d');
  pc.fillStyle = COLOR_MARGIN;
  pc.fillRect(0, 0, 8, 8);
  pc.strokeStyle = COLOR_MARGIN_LINE;
  pc.lineWidth = 1;
  pc.beginPath();
  pc.moveTo(-2, 10); pc.lineTo(10, -2);
  pc.moveTo(-2, 2); pc.lineTo(2, -2);
  pc.moveTo(6, 10); pc.lineTo(10, 6);
  pc.stroke();
  return ctx.createPattern(p, 'repeat');
}

function draw() {
  var img = current.img;
  if (!img) return;
  var blocks = LEVELS[current.level];
  var lay = layout(current.cell, img.naturalWidth, img.naturalHeight);
  var k = OUT_LONG_SIDE / Math.max(lay.w, lay.h);
  canvas.width = Math.max(1, Math.round(lay.w * k));
  canvas.height = Math.max(1, Math.round(lay.h * k));
  var ctx = canvas.getContext('2d');
  ctx.fillStyle = COLOR_BG;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  var c = lay.cell && { x: lay.cell.x * k, y: lay.cell.y * k, w: lay.cell.w * k, h: lay.cell.h * k };
  var i = { x: lay.img.x * k, y: lay.img.y * k, w: lay.img.w * k, h: lay.img.h * k };

  // セルの中の、絵が届かない所（全体を収めるときの余白）。絵の中の黒い帯と見分けられるように斜線にする
  if (c) {
    ctx.fillStyle = hatch(ctx);
    ctx.fillRect(c.x, c.y, c.w, c.h);
  }

  if (blocks > 0) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(mosaicSource(img, blocks), i.x, i.y, i.w, i.h);
  } else {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, i.x, i.y, i.w, i.h);
  }

  if (c) {
    // セルの外にはみ出た所（枠いっぱいのとき、画面では切れて見えない所）を暗くする
    ctx.fillStyle = DIM_OUTSIDE;
    ctx.fillRect(0, 0, canvas.width, c.y);
    ctx.fillRect(0, c.y + c.h, canvas.width, canvas.height - (c.y + c.h));
    ctx.fillRect(0, c.y, c.x, c.h);
    ctx.fillRect(c.x + c.w, c.y, canvas.width - (c.x + c.w), c.h);
    ctx.strokeStyle = COLOR_CELL;
    ctx.lineWidth = 3;
    ctx.strokeRect(c.x + 1.5, c.y + 1.5, c.w - 3, c.h - 3);
  }

  canvas.dataset.state = 'ready';
  canvas.dataset.blocks = String(blocks);
  canvas.dataset.cell = c ? '1' : '0';
  canvas.hidden = false;
  copyImageBtn.disabled = false;
  saveImageBtn.disabled = false;
  imageNote.textContent = wcPage.t(c ? 'debugInfo.page.imageNoteCell' : 'debugInfo.page.imageNoteNoCell');
}

function setLevel(level) {
  current.level = level;
  levelBtns.forEach(function (b) {
    var on = b.dataset.level === level;
    b.classList.toggle('dbg__seg-btn--on', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  draw();
}

function loadImage(mediaId) {
  current.img = null;
  canvas.hidden = true;
  canvas.dataset.state = 'loading';
  copyImageBtn.disabled = true;
  saveImageBtn.disabled = true;
  imageNote.textContent = '';
  if (!mediaId) return;
  var img = new Image();
  // canvas に描いた絵を書き出すには、別オリジンの絵を「読み出してよい」形で読む必要がある
  img.crossOrigin = 'anonymous';
  img.onload = function () {
    if (current.mediaId !== mediaId) return;
    current.img = img;
    draw();
  };
  img.onerror = function () {
    if (current.mediaId !== mediaId) return;
    canvas.dataset.state = 'error';
    imageNote.textContent = wcPage.t('debugInfo.page.imageUnavailable');
  };
  // 開くたびに読み直す（作り直したサムネイルの前の絵が出ないように）
  var url = wcPage.thumbUrl(mediaId);
  img.src = url + (url.indexOf('?') >= 0 ? '&' : '?') + 'dbg=' + Date.now();
}

function show(params) {
  textEl.textContent = params && params.text ? String(params.text) : '';
  statusEl.textContent = '';
  current.mediaId = params && params.mediaId ? String(params.mediaId) : null;
  current.cell = params && params.cell ? params.cell : null;
  // 開き直すたびに強に戻す（弱・なしは、利用者がその都度選んだときだけ）
  current.level = 'strong';
  setLevel('strong');
  loadImage(current.mediaId);
}

document.getElementById('dbg-lead').textContent = wcPage.t('debugInfo.page.lead');
document.getElementById('dbg-image-title').textContent = wcPage.t('debugInfo.page.imageTitle');
document.getElementById('dbg-level-label').textContent = wcPage.t('debugInfo.page.mosaic');
levelBtns.forEach(function (b) {
  b.textContent = wcPage.t('debugInfo.page.level.' + b.dataset.level);
  b.addEventListener('click', function () { setLevel(b.dataset.level); });
});
copyBtn.textContent = wcPage.t('debugInfo.page.copy');
copyImageBtn.textContent = wcPage.t('debugInfo.page.copyImage');
saveImageBtn.textContent = wcPage.t('debugInfo.page.saveImage');
closeBtn.textContent = wcPage.t('debugInfo.page.close');
show(wcPage.params);
wcPage.on('params', show);

copyBtn.addEventListener('click', function () {
  // sandbox の iframe からはクリップボードに書けないので、本体に書いてもらう
  wcPage.clipboard.writeText(textEl.textContent).then(function () {
    statusEl.textContent = wcPage.t('debugInfo.page.copied');
  }, function () {
    statusEl.textContent = wcPage.t('debugInfo.page.copyFailed');
  });
});
copyImageBtn.addEventListener('click', function () {
  var dataUrl;
  try {
    dataUrl = canvas.toDataURL('image/png');
  } catch (e) {
    statusEl.textContent = wcPage.t('debugInfo.page.imageCopyFailed');
    return;
  }
  wcPage.clipboard.writeImage(dataUrl).then(function () {
    statusEl.textContent = wcPage.t('debugInfo.page.imageCopied');
  }, function () {
    statusEl.textContent = wcPage.t('debugInfo.page.imageCopyFailed');
  });
});
saveImageBtn.addEventListener('click', function () {
  var dataUrl;
  try {
    dataUrl = canvas.toDataURL('image/png');
  } catch (e) {
    statusEl.textContent = wcPage.t('debugInfo.page.imageSaveFailed');
    return;
  }
  // 名前にメディアの情報は入れない（保存先は利用者がダイアログで選ぶ）
  wcPage.saveImage(dataUrl, { suggestedName: 'whitecanvas-debug' }).then(function (saved) {
    statusEl.textContent = saved ? wcPage.t('debugInfo.page.imageSaved') : '';
  }, function () {
    statusEl.textContent = wcPage.t('debugInfo.page.imageSaveFailed');
  });
});
closeBtn.addEventListener('click', function () { wcPage.close(); });
copyBtn.focus();
