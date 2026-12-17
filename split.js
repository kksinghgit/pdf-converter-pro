const dropZone = document.getElementById('dropZone');
const pdfInput = document.getElementById('pdfInput');
const rangeBox = document.getElementById('rangeBox');
const pageRangeInput = document.getElementById('pageRangeInput');
const maxPagesLabel = document.getElementById('maxPagesLabel');
const statusEl = document.getElementById('status');
const summaryCards = document.getElementById('summaryCards');
const splitBtn = document.getElementById('splitBtn');

let loadedBytes = null;
let loadedFileName = 'document.pdf';
let totalPageCount = 0;

function getMode() {
  return document.querySelector('input[name="splitMode"]:checked').value;
}

document.querySelectorAll('input[name="splitMode"]').forEach((radio) => {
  radio.addEventListener('change', updateUIState);
});

pageRangeInput.addEventListener('input', updateUIState);

dropZone.addEventListener('click', () => pdfInput.click());
dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('dragover'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('dragover');
  if (e.dataTransfer.files[0]) loadPdfFile(e.dataTransfer.files[0]);
});
pdfInput.addEventListener('change', (e) => {
  if (e.target.files[0]) loadPdfFile(e.target.files[0]);
});

function parsePageRanges(input, maxPages) {
  const pages = [];
  const seen = new Set();
  const parts = input.split(',').map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return { error: 'Enter at least one page number or range (e.g., 1-3, 5).' };

  for (const part of parts) {
    if (/^\d+$/.test(part)) {
      const num = parseInt(part, 10);
      if (num < 1 || num > maxPages) return { error: `Page ${num} is out of range (1-${maxPages}).` };
      if (!seen.has(num)) { seen.add(num); pages.push(num - 1); }
    } else if (/^(\d+)\s*-\s*(\d+)$/.test(part)) {
      const [, startStr, endStr] = part.match(/^(\d+)\s*-\s*(\d+)$/);
      const start = parseInt(startStr, 10);
      const end = parseInt(endStr, 10);
      if (start < 1 || end > maxPages || start > end) {
        return { error: `Invalid range "${part}". Must be within 1-${maxPages}.` };
      }
      for (let i = start; i <= end; i++) {
        if (!seen.has(i)) { seen.add(i); pages.push(i - 1); }
      }
    } else {
      return { error: `Invalid format "${part}". Use numbers and hyphens like 1-3, 5.` };
    }
  }
  return { indices: pages };
}

async function loadPdfFile(file) {
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    statusEl.style.color = '#dc2626';
    statusEl.textContent = 'Please select a valid PDF file.';
    return;
  }

  statusEl.style.color = '#334155';
  statusEl.textContent = 'Reading PDF...';
  splitBtn.disabled = true;

  try {
    const buffer = await file.arrayBuffer();
    const doc = await PDFLib.PDFDocument.load(buffer);
    loadedBytes = buffer;
    loadedFileName = file.name;
    totalPageCount = doc.getPageCount();

    maxPagesLabel.textContent = totalPageCount;
    pageRangeInput.value = totalPageCount > 1 ? `1-${Math.min(2, totalPageCount)}` : '1';
    document.getElementById('statFile').textContent = file.name;
    document.getElementById('statTotal').textContent = totalPageCount;
    summaryCards.style.display = 'flex';
    updateUIState();
  } catch (err) {
    console.error(err);
    loadedBytes = null;
    summaryCards.style.display = 'none';
    rangeBox.style.display = 'none';
    statusEl.style.color = '#dc2626';
    statusEl.textContent = 'Could not read PDF. If it is password-protected, unlock it first.';
  }
}

function updateUIState() {
  if (!loadedBytes) return;
  const mode = getMode();

  if (mode === 'burst') {
    rangeBox.style.display = 'none';
    splitBtn.textContent = `Split All ${totalPageCount} Pages (.zip)`;
    document.getElementById('statSelected').textContent = `${totalPageCount} files (ZIP)`;
    statusEl.style.color = '#16a34a';
    statusEl.textContent = `Ready to split all ${totalPageCount} pages into separate PDF files.`;
    splitBtn.disabled = false;
  } else {
    rangeBox.style.display = 'block';
    splitBtn.textContent = 'Extract & Download PDF';
    const parsed = parsePageRanges(pageRangeInput.value, totalPageCount);
    if (parsed.error) {
      document.getElementById('statSelected').textContent = 'Invalid range';
      statusEl.style.color = '#dc2626';
      statusEl.textContent = parsed.error;
      splitBtn.disabled = true;
    } else {
      const count = parsed.indices.length;
      document.getElementById('statSelected').textContent = `${count} page${count === 1 ? '' : 's'}`;
      statusEl.style.color = '#16a34a';
      statusEl.textContent = `Ready to extract ${count} page${count === 1 ? '' : 's'}.`;
      splitBtn.disabled = false;
    }
  }
}

splitBtn.addEventListener('click', async () => {
  if (!loadedBytes) return;
  const mode = getMode();
  const baseName = loadedFileName.replace(/\.pdf$/i, '');
  splitBtn.disabled = true;

  try {
    const srcDoc = await PDFLib.PDFDocument.load(loadedBytes);

    if (mode === 'extract') {
      const parsed = parsePageRanges(pageRangeInput.value, totalPageCount);
      if (parsed.error) return;

      statusEl.style.color = '#334155';
      statusEl.textContent = 'Extracting pages...';

      const outDoc = await PDFLib.PDFDocument.create();
      const copiedPages = await outDoc.copyPages(srcDoc, parsed.indices);
      copiedPages.forEach((p) => outDoc.addPage(p));

      const outBytes = await outDoc.save();
      triggerDownload(new Blob([outBytes], { type: 'application/pdf' }), `${baseName}-extracted.pdf`);

      statusEl.style.color = '#16a34a';
      statusEl.textContent = `Extracted ${parsed.indices.length} page(s) successfully!`;
    } else {
      const zip = new JSZip();
      const padLen = String(totalPageCount).length;

      for (let i = 0; i < totalPageCount; i++) {
        statusEl.style.color = '#334155';
        statusEl.textContent = `Splitting page ${i + 1} of ${totalPageCount}...`;

        const singleDoc = await PDFLib.PDFDocument.create();
        const [copiedPage] = await singleDoc.copyPages(srcDoc, [i]);
        singleDoc.addPage(copiedPage);
        const pageBytes = await singleDoc.save();

        const pageNum = String(i + 1).padStart(padLen, '0');
        zip.file(`${baseName}-page-${pageNum}.pdf`, pageBytes);
      }

      statusEl.textContent = 'Creating ZIP archive...';
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      triggerDownload(zipBlob, `${baseName}-split-pages.zip`);

      statusEl.style.color = '#16a34a';
      statusEl.textContent = `Split ${totalPageCount} pages into ${baseName}-split-pages.zip!`;
    }
  } catch (err) {
    console.error(err);
    statusEl.style.color = '#dc2626';
    statusEl.textContent = 'Error splitting PDF. Please try again.';
  } finally {
    splitBtn.disabled = false;
  }
});

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
