pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.js';

const dropZone = document.getElementById('dropZone');
const pdfInput = document.getElementById('pdfInput');
const statusEl = document.getElementById('status');
const summaryCards = document.getElementById('summaryCards');
const downloadBtn = document.getElementById('downloadPdfBtn');

let compressedBytes = null;
let outputFileName = 'compressed.pdf';

const PRESETS = {
  extreme: { scale: 1.0, quality: 0.55 },
  recommended: { scale: 1.5, quality: 0.75 },
};

const formatBytes = (bytes) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(2)} MB`;
};

dropZone.addEventListener('click', () => pdfInput.click());
dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('dragover'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('dragover');
  if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
});
pdfInput.addEventListener('change', (e) => {
  if (e.target.files[0]) handleFile(e.target.files[0]);
});

async function handleFile(file) {
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    statusEl.textContent = 'Please select a valid PDF file.';
    return;
  }

  const mode = document.querySelector('input[name="compressLevel"]:checked').value;
  outputFileName = file.name.replace(/\.pdf$/i, '-compressed.pdf');
  downloadBtn.disabled = true;
  summaryCards.style.display = 'none';
  statusEl.style.color = '#334155';
  statusEl.textContent = 'Reading PDF...';

  try {
    const arrayBuffer = await file.arrayBuffer();
    const originalSize = arrayBuffer.byteLength;

    if (mode === 'lossless') {
      statusEl.textContent = 'Stripping metadata & optimizing object streams...';
      const srcDoc = await PDFLib.PDFDocument.load(arrayBuffer);
      srcDoc.setTitle('');
      srcDoc.setAuthor('');
      srcDoc.setSubject('');
      srcDoc.setKeywords([]);
      srcDoc.setProducer('');
      srcDoc.setCreator('');
      compressedBytes = await srcDoc.save({ useObjectStreams: true });
    } else {
      const { scale, quality } = PRESETS[mode];
      const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      const outDoc = await PDFLib.PDFDocument.create();

      for (let i = 1; i <= pdf.numPages; i++) {
        statusEl.textContent = `Compressing page ${i} of ${pdf.numPages}...`;
        const page = await pdf.getPage(i);
        const viewport = page.getViewport({ scale });

        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext('2d');

        await page.render({ canvasContext: ctx, viewport }).promise;

        const jpegDataUrl = canvas.toDataURL('image/jpeg', quality);
        const jpegImage = await outDoc.embedJpg(jpegDataUrl);

        const origViewport = page.getViewport({ scale: 1.0 });
        const outPage = outDoc.addPage([origViewport.width, origViewport.height]);
        outPage.drawImage(jpegImage, {
          x: 0,
          y: 0,
          width: origViewport.width,
          height: origViewport.height,
        });
        page.cleanup();
      }

      compressedBytes = await outDoc.save({ useObjectStreams: true });
    }

    const newSize = compressedBytes.byteLength;
    const savedPercent = Math.max(0, Math.round(((originalSize - newSize) / originalSize) * 100));

    document.getElementById('origSize').textContent = formatBytes(originalSize);
    document.getElementById('compSize').textContent = formatBytes(newSize);
    document.getElementById('savedPct').textContent = `${savedPercent}%`;
    summaryCards.style.display = 'flex';
    statusEl.style.color = '#16a34a';
    statusEl.textContent = newSize >= originalSize
      ? 'File is already well-optimized. Try "Extreme" mode for smaller size.'
      : 'Compression complete!';
    downloadBtn.disabled = false;
  } catch (err) {
    console.error(err);
    statusEl.style.color = '#dc2626';
    statusEl.textContent = 'Error compressing PDF. If it is password-protected, unlock it first.';
  }
}

downloadBtn.addEventListener('click', () => {
  if (!compressedBytes) return;
  const blob = new Blob([compressedBytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = outputFileName;
  a.click();
  URL.revokeObjectURL(url);
});
