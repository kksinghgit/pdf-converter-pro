pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.js';

const dropZone = document.getElementById('dropZone');
const pdfInput = document.getElementById('pdfInput');
const statusEl = document.getElementById('status');
const cropWorkspace = document.getElementById('cropWorkspace');
const pdfStage = document.getElementById('pdfStage');
const pdfCanvas = document.getElementById('pdfCanvas');
const cropBox = document.getElementById('cropBox');
const cropDimBadge = document.getElementById('cropDimBadge');
const pageIndicator = document.getElementById('pageIndicator');
const prevPageBtn = document.getElementById('prevPageBtn');
const nextPageBtn = document.getElementById('nextPageBtn');
const cropDownloadBtn = document.getElementById('cropDownloadBtn');
const fitThermalCheckbox = document.getElementById('fitThermal');

let rawPdfBytes = null;
let loadedFileName = 'document.pdf';
let pdfJsDoc = null;
let currentPage = 1;
let totalPages = 0;

// Normalized crop rectangle in fractions [0..1] from top-left of page
let cropRect = { x: 0.05, y: 0.05, w: 0.90, h: 0.90 };

const PRESETS = {
  custom:   { x: 0.08, y: 0.08, w: 0.84, h: 0.84, thermal: false },
  flipkart: { x: 0.16, y: 0.03, w: 0.68, h: 0.45, thermal: true },
  meesho:   { x: 0.03, y: 0.02, w: 0.94, h: 0.41, thermal: true },
  amazon:   { x: 0.05, y: 0.03, w: 0.90, h: 0.48, thermal: true },
  trim:     { x: 0.05, y: 0.05, w: 0.90, h: 0.90, thermal: false },
};

document.querySelectorAll('.preset-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.preset-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const p = PRESETS[btn.dataset.preset];
    if (p) {
      cropRect = { x: p.x, y: p.y, w: p.w, h: p.h };
      fitThermalCheckbox.checked = p.thermal;
      syncCropBoxUI();
    }
  });
});

function syncCropBoxUI() {
  cropBox.style.left = `${cropRect.x * 100}%`;
  cropBox.style.top = `${cropRect.y * 100}%`;
  cropBox.style.width = `${cropRect.w * 100}%`;
  cropBox.style.height = `${cropRect.h * 100}%`;
  cropDimBadge.textContent = `${Math.round(cropRect.w * 100)}% Ã— ${Math.round(cropRect.h * 100)}%`;
}

// --- Interactive Drag & Resize on Crop Box ---
let dragMode = null; // 'move' | 'nw' | 'ne' | 'sw' | 'se'
let startPointer = { x: 0, y: 0 };
let startRect = { ...cropRect };

cropBox.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  const handle = e.target.closest('.crop-handle');
  dragMode = handle ? handle.dataset.dir : 'move';
  startPointer = { x: e.clientX, y: e.clientY };
  startRect = { ...cropRect };
  cropBox.setPointerCapture(e.pointerId);

  document.querySelectorAll('.preset-btn').forEach((b) => b.classList.remove('active'));
  document.querySelector('.preset-btn[data-preset="custom"]').classList.add('active');
});

cropBox.addEventListener('pointermove', (e) => {
  if (!dragMode) return;
  const stageRect = pdfStage.getBoundingClientRect();
  const dx = (e.clientX - startPointer.x) / stageRect.width;
  const dy = (e.clientY - startPointer.y) / stageRect.height;
  const minSize = 0.08;

  if (dragMode === 'move') {
    cropRect.x = Math.min(1 - startRect.w, Math.max(0, startRect.x + dx));
    cropRect.y = Math.min(1 - startRect.h, Math.max(0, startRect.y + dy));
  } else {
    let { x, y, w, h } = startRect;
    if (dragMode.includes('w')) {
      const newX = Math.min(x + w - minSize, Math.max(0, x + dx));
      w += x - newX;
      x = newX;
    }
    if (dragMode.includes('e')) {
      w = Math.min(1 - x, Math.max(minSize, w + dx));
    }
    if (dragMode.includes('n')) {
      const newY = Math.min(y + h - minSize, Math.max(0, y + dy));
      h += y - newY;
      y = newY;
    }
    if (dragMode.includes('s')) {
      h = Math.min(1 - y, Math.max(minSize, h + dy));
    }
    cropRect = { x, y, w, h };
  }
  syncCropBoxUI();
});

cropBox.addEventListener('pointerup', () => { dragMode = null; });

// --- File Upload ---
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
  cropDownloadBtn.disabled = true;

  try {
    const buffer = await file.arrayBuffer();
    await PDFLib.PDFDocument.load(buffer);
    rawPdfBytes = buffer;
    loadedFileName = file.name;
    currentPage = 1;

    pdfJsDoc = await pdfjsLib.getDocument({ data: buffer.slice(0) }).promise;
    totalPages = pdfJsDoc.numPages;

    cropWorkspace.style.display = 'block';
    syncCropBoxUI();
    await renderPage(currentPage);

    cropDownloadBtn.disabled = false;
    statusEl.style.color = '#16a34a';
    statusEl.textContent = 'Adjust the blue crop box or pick a label preset, then click Crop & Download PDF.';
  } catch (err) {
    console.error(err);
    statusEl.style.color = '#dc2626';
    statusEl.textContent = 'Could not load PDF. If it is password-protected, unlock it first.';
  }
}

async function renderPage(num) {
  const page = await pdfJsDoc.getPage(num);
  const viewport = page.getViewport({ scale: 1.25 });
  pdfCanvas.width = viewport.width;
  pdfCanvas.height = viewport.height;
  await page.render({ canvasContext: pdfCanvas.getContext('2d'), viewport }).promise;
  page.cleanup();

  pageIndicator.textContent = `Page ${num} of ${totalPages}`;
  prevPageBtn.disabled = num <= 1;
  nextPageBtn.disabled = num >= totalPages;
}

prevPageBtn.addEventListener('click', () => { if (currentPage > 1) renderPage(--currentPage); });
nextPageBtn.addEventListener('click', () => { if (currentPage < totalPages) renderPage(++currentPage); });

cropDownloadBtn.addEventListener('click', async () => {
  if (!rawPdfBytes) return;
  const scope = document.querySelector('input[name="applyScope"]:checked').value;
  const fitThermal = fitThermalCheckbox.checked;

  cropDownloadBtn.disabled = true;
  statusEl.style.color = '#334155';
  statusEl.textContent = 'Cropping PDF pages...';

  try {
    const srcDoc = await PDFLib.PDFDocument.load(rawPdfBytes);
    const srcPages = srcDoc.getPages();

    if (!fitThermal) {
      // Lossless vector CropBox & MediaBox update
      srcPages.forEach((page, idx) => {
        if (scope === 'current' && idx !== currentPage - 1) return;
        const { width, height } = page.getSize();
        const cropX = cropRect.x * width;
        const cropW = cropRect.w * width;
        const cropH = cropRect.h * height;
        // Convert top-left DOM Y to bottom-left PDF Y
        const cropY = height - (cropRect.y + cropRect.h) * height;

        page.setCropBox(cropX, cropY, cropW, cropH);
        page.setMediaBox(cropX, cropY, cropW, cropH);
      });

      const outBytes = await srcDoc.save();
      triggerDownload(outBytes);
    } else {
      // Embed cropped region onto a crisp 4x6 inch (288 x 432 pt) thermal label page
      const outDoc = await PDFLib.PDFDocument.create();
      const thermalW = 288; // 4 inches * 72 pt
      const thermalH = 432; // 6 inches * 72 pt

      for (let i = 0; i < srcPages.length; i++) {
        if (scope === 'current' && i !== currentPage - 1) {
          const [copied] = await outDoc.copyPages(srcDoc, [i]);
          outDoc.addPage(copied);
          continue;
        }

        const origPage = srcPages[i];
        const { width, height } = origPage.getSize();
        const left = cropRect.x * width;
        const right = (cropRect.x + cropRect.w) * width;
        const top = height - cropRect.y * height;
        const bottom = height - (cropRect.y + cropRect.h) * height;

        const embeddedPage = await outDoc.embedPage(origPage, {
          left,
          bottom,
          right,
          top,
        });

        const newPage = outDoc.addPage([thermalW, thermalH]);
        const scale = Math.min(thermalW / embeddedPage.width, thermalH / embeddedPage.height);
        const drawW = embeddedPage.width * scale;
        const drawH = embeddedPage.height * scale;

        newPage.drawPage(embeddedPage, {
          x: (thermalW - drawW) / 2,
          y: (thermalH - drawH) / 2,
          width: drawW,
          height: drawH,
        });
      }

      const outBytes = await outDoc.save();
      triggerDownload(outBytes);
    }

    statusEl.style.color = '#16a34a';
    statusEl.textContent = 'Cropped PDF downloaded successfully!';
  } catch (err) {
    console.error(err);
    statusEl.style.color = '#dc2626';
    statusEl.textContent = 'Error cropping PDF. Please try again.';
  } finally {
    cropDownloadBtn.disabled = false;
  }
});

function triggerDownload(bytes) {
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = loadedFileName.replace(/\.pdf$/i, '-cropped.pdf');
  a.click();
  URL.revokeObjectURL(url);
}
