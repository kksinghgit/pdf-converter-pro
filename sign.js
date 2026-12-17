pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.js';

const dropZone = document.getElementById('dropZone');
const pdfInput = document.getElementById('pdfInput');
const statusEl = document.getElementById('status');
const signWorkspace = document.getElementById('signWorkspace');
const pdfStage = document.getElementById('pdfStage');
const pdfCanvas = document.getElementById('pdfCanvas');
const pageIndicator = document.getElementById('pageIndicator');
const prevPageBtn = document.getElementById('prevPageBtn');
const nextPageBtn = document.getElementById('nextPageBtn');
const saveSignedBtn = document.getElementById('saveSignedBtn');
const sigWidthRange = document.getElementById('sigWidthRange');

let rawPdfBytes = null;
let loadedFileName = 'document.pdf';
let pdfJsDoc = null;
let currentPage = 1;
let totalPages = 0;
let activeTab = 'draw';
let uploadedSigDataUrl = null;
let hasDrawn = false;

// Placements per page: { [pageNum]: [ { xPct, yPct, widthPct, dataUrl } ] }
let placements = {};

// --- Signature Pad Drawing ---
const sigPad = document.getElementById('sigPad');
const sigCtx = sigPad.getContext('2d');
let drawing = false;

function getPadCoords(e) {
  const rect = sigPad.getBoundingClientRect();
  const clientX = e.touches ? e.touches[0].clientX : e.clientX;
  const clientY = e.touches ? e.touches[0].clientY : e.clientY;
  return {
    x: (clientX - rect.left) * (sigPad.width / rect.width),
    y: (clientY - rect.top) * (sigPad.height / rect.height),
  };
}

function startDraw(e) {
  e.preventDefault();
  drawing = true;
  hasDrawn = true;
  const { x, y } = getPadCoords(e);
  sigCtx.strokeStyle = document.getElementById('inkColor').value;
  sigCtx.lineWidth = 2.6;
  sigCtx.lineCap = 'round';
  sigCtx.lineJoin = 'round';
  sigCtx.beginPath();
  sigCtx.moveTo(x, y);
}

function moveDraw(e) {
  if (!drawing) return;
  e.preventDefault();
  const { x, y } = getPadCoords(e);
  sigCtx.lineTo(x, y);
  sigCtx.stroke();
}

function endDraw() { drawing = false; }

sigPad.addEventListener('mousedown', startDraw);
sigPad.addEventListener('mousemove', moveDraw);
window.addEventListener('mouseup', endDraw);
sigPad.addEventListener('touchstart', startDraw, { passive: false });
sigPad.addEventListener('touchmove', moveDraw, { passive: false });
sigPad.addEventListener('touchend', endDraw);

document.getElementById('clearPadBtn').addEventListener('click', () => {
  sigCtx.clearRect(0, 0, sigPad.width, sigPad.height);
  hasDrawn = false;
});

// --- Signature Mode Tabs ---
document.querySelectorAll('.sig-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.sig-tab').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    activeTab = btn.dataset.tab;
    document.getElementById('tabDraw').style.display = activeTab === 'draw' ? 'flex' : 'none';
    document.getElementById('tabType').style.display = activeTab === 'type' ? 'block' : 'none';
    document.getElementById('tabUpload').style.display = activeTab === 'upload' ? 'block' : 'none';
  });
});

document.getElementById('sigImgInput').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => { uploadedSigDataUrl = reader.result; };
  reader.readAsDataURL(file);
});

function getCurrentSignaturePng() {
  if (activeTab === 'draw') {
    if (!hasDrawn) return null;
    return trimCanvas(sigPad);
  }
  if (activeTab === 'type') {
    const text = document.getElementById('typedSigInput').value.trim();
    if (!text) return null;
    const c = document.createElement('canvas');
    c.width = 460;
    c.height = 110;
    const ctx = c.getContext('2d');
    ctx.font = document.getElementById('typedFont').value;
    ctx.fillStyle = document.getElementById('typedColor').value;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 14, 55);
    return trimCanvas(c);
  }
  if (activeTab === 'upload') {
    return uploadedSigDataUrl;
  }
  return null;
}

// Crops transparent padding around drawn/typed signature
function trimCanvas(canvas) {
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const imgData = ctx.getImageData(0, 0, width, height).data;
  let minX = width, minY = height, maxX = 0, maxY = 0, found = false;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (imgData[(y * width + x) * 4 + 3] > 0) {
        found = true;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (!found) return null;

  const pad = 6;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(width - 1, maxX + pad);
  maxY = Math.min(height - 1, maxY + pad);

  const trimmed = document.createElement('canvas');
  trimmed.width = maxX - minX + 1;
  trimmed.height = maxY - minY + 1;
  trimmed.getContext('2d').drawImage(
    canvas, minX, minY, trimmed.width, trimmed.height, 0, 0, trimmed.width, trimmed.height
  );
  return trimmed.toDataURL('image/png');
}

// --- Load PDF ---
dropZone.addEventListener('click', () => pdfInput.click());
dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('dragover'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('dragover');
  if (e.dataTransfer.files[0]) loadPdf(e.dataTransfer.files[0]);
});
pdfInput.addEventListener('change', (e) => {
  if (e.target.files[0]) loadPdf(e.target.files[0]);
});

async function loadPdf(file) {
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    statusEl.style.color = '#dc2626';
    statusEl.textContent = 'Please select a valid PDF file.';
    return;
  }

  statusEl.style.color = '#334155';
  statusEl.textContent = 'Loading PDF preview...';

  try {
    const buffer = await file.arrayBuffer();
    await PDFLib.PDFDocument.load(buffer); // Verify unencrypted
    rawPdfBytes = buffer;
    loadedFileName = file.name;
    placements = {};
    currentPage = 1;

    pdfJsDoc = await pdfjsLib.getDocument({ data: buffer.slice(0) }).promise;
    totalPages = pdfJsDoc.numPages;

    signWorkspace.style.display = 'block';
    await renderPage(currentPage);
    statusEl.style.color = '#16a34a';
    statusEl.textContent = 'Draw, type, or upload your signature above, then click on the PDF page to stamp it.';
  } catch (err) {
    console.error(err);
    statusEl.style.color = '#dc2626';
    statusEl.textContent = 'Could not load PDF. If it is password-protected, unlock it first.';
  }
}

async function renderPage(num) {
  const page = await pdfJsDoc.getPage(num);
  const viewport = page.getViewport({ scale: 1.35 });
  pdfCanvas.width = viewport.width;
  pdfCanvas.height = viewport.height;
  await page.render({ canvasContext: pdfCanvas.getContext('2d'), viewport }).promise;
  page.cleanup();

  pageIndicator.textContent = `Page ${num} of ${totalPages}`;
  prevPageBtn.disabled = num <= 1;
  nextPageBtn.disabled = num >= totalPages;
  renderOverlays();
}

prevPageBtn.addEventListener('click', () => { if (currentPage > 1) renderPage(--currentPage); });
nextPageBtn.addEventListener('click', () => { if (currentPage < totalPages) renderPage(++currentPage); });

document.getElementById('clearPageSigsBtn').addEventListener('click', () => {
  placements[currentPage] = [];
  renderOverlays();
});

// Click on PDF canvas to place signature
pdfStage.addEventListener('click', (e) => {
  if (e.target.closest('.placed-sig')) return;
  const dataUrl = getCurrentSignaturePng();
  if (!dataUrl) {
    statusEl.style.color = '#dc2626';
    statusEl.textContent = 'Please draw, type, or upload a signature first before clicking the page.';
    return;
  }

  const rect = pdfStage.getBoundingClientRect();
  const xPct = (e.clientX - rect.left) / rect.width;
  const yPct = (e.clientY - rect.top) / rect.height;
  const widthPct = parseInt(sigWidthRange.value, 10) / rect.width;

  if (!placements[currentPage]) placements[currentPage] = [];
  placements[currentPage].push({ xPct, yPct, widthPct, dataUrl });

  statusEl.style.color = '#16a34a';
  statusEl.textContent = 'Signature placed! Drag to fine-tune position, or click Download Signed PDF.';
  renderOverlays();
});

function renderOverlays() {
  pdfStage.querySelectorAll('.placed-sig').forEach((el) => el.remove());
  const list = placements[currentPage] || [];

  list.forEach((sig, idx) => {
    const box = document.createElement('div');
    box.className = 'placed-sig';
    box.style.left = `${sig.xPct * 100}%`;
    box.style.top = `${sig.yPct * 100}%`;
    box.style.width = `${sig.widthPct * 100}%`;

    const img = document.createElement('img');
    img.src = sig.dataUrl;

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'del-stamp';
    del.innerHTML = '&times;';
    del.title = 'Remove signature';
    del.addEventListener('click', (e) => {
      e.stopPropagation();
      list.splice(idx, 1);
      renderOverlays();
    });

    // Allow dragging placed signature
    let draggingSig = false;
    box.addEventListener('pointerdown', (e) => {
      if (e.target === del) return;
      draggingSig = true;
      box.setPointerCapture(e.pointerId);
    });
    box.addEventListener('pointermove', (e) => {
      if (!draggingSig) return;
      const rect = pdfStage.getBoundingClientRect();
      sig.xPct = Math.min(0.95, Math.max(0.05, (e.clientX - rect.left) / rect.width));
      sig.yPct = Math.min(0.95, Math.max(0.05, (e.clientY - rect.top) / rect.height));
      box.style.left = `${sig.xPct * 100}%`;
      box.style.top = `${sig.yPct * 100}%`;
    });
    box.addEventListener('pointerup', () => { draggingSig = false; });

    box.appendChild(img);
    box.appendChild(del);
    pdfStage.appendChild(box);
  });

  const totalStamps = Object.values(placements).reduce((acc, arr) => acc + arr.length, 0);
  saveSignedBtn.disabled = totalStamps === 0;
}

saveSignedBtn.addEventListener('click', async () => {
  if (!rawPdfBytes) return;
  saveSignedBtn.disabled = true;
  statusEl.style.color = '#334155';
  statusEl.textContent = 'Embedding signatures into PDF...';

  try {
    const pdfDoc = await PDFLib.PDFDocument.load(rawPdfBytes);
    const pages = pdfDoc.getPages();

    for (const [pageStr, list] of Object.entries(placements)) {
      if (!list || !list.length) continue;
      const page = pages[parseInt(pageStr, 10) - 1];
      const { width: pdfW, height: pdfH } = page.getSize();

      for (const sig of list) {
        const isPng = sig.dataUrl.startsWith('data:image/png');
        const embedded = isPng
          ? await pdfDoc.embedPng(sig.dataUrl)
          : await pdfDoc.embedJpg(sig.dataUrl);

        const drawW = sig.widthPct * pdfW;
        const aspect = embedded.height / embedded.width;
        const drawH = drawW * aspect;

        // Convert top-left DOM center coordinates to bottom-left PDF coordinates
        const centerX = sig.xPct * pdfW;
        const centerY = pdfH - sig.yPct * pdfH;

        page.drawImage(embedded, {
          x: centerX - drawW / 2,
          y: centerY - drawH / 2,
          width: drawW,
          height: drawH,
        });
      }
    }

    const outBytes = await pdfDoc.save();
    const blob = new Blob([outBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = loadedFileName.replace(/\.pdf$/i, '-signed.pdf');
    a.click();
    URL.revokeObjectURL(url);

    statusEl.style.color = '#16a34a';
    statusEl.textContent = 'Signed PDF downloaded successfully!';
  } catch (err) {
    console.error(err);
    statusEl.style.color = '#dc2626';
    statusEl.textContent = 'Error saving signed PDF. Please try again.';
  } finally {
    saveSignedBtn.disabled = false;
  }
});
