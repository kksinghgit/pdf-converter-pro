pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.js';

const dropZone = document.getElementById('dropZone');
const pdfInput = document.getElementById('pdfInput');
const statusEl = document.getElementById('status');
const bulkBar = document.getElementById('bulkBar');
const pagesGrid = document.getElementById('pagesGrid');
const summaryCards = document.getElementById('summaryCards');
const savePdfBtn = document.getElementById('savePdfBtn');

let loadedBytes = null;
let loadedFileName = 'document.pdf';
let originalCount = 0;
let pageStates = []; // { origIndex: 0-based, rotation: 0|90|180|270, canvas: HTMLCanvasElement }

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
  statusEl.textContent = 'Rendering page thumbnails...';
  savePdfBtn.disabled = true;
  pagesGrid.innerHTML = '';
  bulkBar.style.display = 'none';
  summaryCards.style.display = 'none';

  try {
    const buffer = await file.arrayBuffer();
    // Validate with pdf-lib first
    const libDoc = await PDFLib.PDFDocument.load(buffer);
    loadedBytes = buffer;
    loadedFileName = file.name;
    originalCount = libDoc.getPageCount();
    pageStates = [];

    const pdf = await pdfjsLib.getDocument({ data: buffer.slice(0) }).promise;

    for (let i = 1; i <= pdf.numPages; i++) {
      statusEl.textContent = `Loading page ${i} of ${pdf.numPages}...`;
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 0.35 });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
      page.cleanup();

      pageStates.push({
        origIndex: i - 1,
        rotation: 0,
        canvas,
      });
    }

    renderGrid();
    bulkBar.style.display = 'flex';
    summaryCards.style.display = 'flex';
    statusEl.style.color = '#16a34a';
    statusEl.textContent = 'Ready! Rotate or delete pages below, then click Save & Download PDF.';
  } catch (err) {
    console.error(err);
    statusEl.style.color = '#dc2626';
    statusEl.textContent = 'Could not load PDF. If it is password-protected, unlock it first.';
  }
}

function renderGrid() {
  pagesGrid.innerHTML = '';

  pageStates.forEach((item, idx) => {
    const card = document.createElement('div');
    card.className = 'page-card';

    const thumbWrap = document.createElement('div');
    thumbWrap.className = 'page-thumb-wrap';
    item.canvas.style.transform = `rotate(${item.rotation}deg)`;
    thumbWrap.appendChild(item.canvas);

    const label = document.createElement('div');
    label.className = 'page-label';
    label.textContent = `Page ${item.origIndex + 1}${item.rotation ? ` (${item.rotation}\u00B0)` : ''}`;

    const controls = document.createElement('div');
    controls.className = 'page-controls';
    controls.innerHTML = `
      <button type="button" title="Rotate Left 90\u00B0" data-act="left">&#8634;</button>
      <button type="button" title="Rotate Right 90\u00B0" data-act="right">&#8635;</button>
      <button type="button" class="del-btn" title="Delete Page" data-act="del">&times;</button>
    `;

    controls.querySelector('[data-act="left"]').addEventListener('click', () => {
      item.rotation = (item.rotation + 270) % 360;
      renderGrid();
    });
    controls.querySelector('[data-act="right"]').addEventListener('click', () => {
      item.rotation = (item.rotation + 90) % 360;
      renderGrid();
    });
    controls.querySelector('[data-act="del"]').addEventListener('click', () => {
      if (pageStates.length <= 1) {
        statusEl.style.color = '#dc2626';
        statusEl.textContent = 'You must keep at least 1 page in the PDF.';
        return;
      }
      pageStates.splice(idx, 1);
      renderGrid();
    });

    card.appendChild(thumbWrap);
    card.appendChild(label);
    card.appendChild(controls);
    pagesGrid.appendChild(card);
  });

  document.getElementById('statOrig').textContent = originalCount;
  document.getElementById('statKeep').textContent = pageStates.length;
  document.getElementById('statDel').textContent = originalCount - pageStates.length;
  savePdfBtn.disabled = pageStates.length === 0;
}

document.getElementById('rotateAllLeftBtn').addEventListener('click', () => {
  pageStates.forEach((p) => { p.rotation = (p.rotation + 270) % 360; });
  renderGrid();
});

document.getElementById('rotateAllRightBtn').addEventListener('click', () => {
  pageStates.forEach((p) => { p.rotation = (p.rotation + 90) % 360; });
  renderGrid();
});

document.getElementById('resetPagesBtn').addEventListener('click', () => {
  if (!loadedBytes) return;
  const file = pdfInput.files[0];
  if (file) {
    loadPdf(file);
  } else {
    // Re-load from existing bytes
    loadPdf(new File([loadedBytes], loadedFileName, { type: 'application/pdf' }));
  }
});

savePdfBtn.addEventListener('click', async () => {
  if (!loadedBytes || pageStates.length === 0) return;
  savePdfBtn.disabled = true;
  statusEl.style.color = '#334155';
  statusEl.textContent = 'Saving updated PDF...';

  try {
    const srcDoc = await PDFLib.PDFDocument.load(loadedBytes);
    const outDoc = await PDFLib.PDFDocument.create();

    const indices = pageStates.map((p) => p.origIndex);
    const copiedPages = await outDoc.copyPages(srcDoc, indices);

    copiedPages.forEach((page, idx) => {
      const addAngle = pageStates[idx].rotation;
      if (addAngle !== 0) {
        const currentAngle = page.getRotation().angle || 0;
        page.setRotation(PDFLib.degrees((currentAngle + addAngle) % 360));
      }
      outDoc.addPage(page);
    });

    const outBytes = await outDoc.save();
    const blob = new Blob([outBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = loadedFileName.replace(/\.pdf$/i, '-edited.pdf');
    a.click();
    URL.revokeObjectURL(url);

    statusEl.style.color = '#16a34a';
    statusEl.textContent = `Saved PDF with ${pageStates.length} page(s) successfully!`;
  } catch (err) {
    console.error(err);
    statusEl.style.color = '#dc2626';
    statusEl.textContent = 'Error saving PDF. Please try again.';
  } finally {
    savePdfBtn.disabled = false;
  }
});

