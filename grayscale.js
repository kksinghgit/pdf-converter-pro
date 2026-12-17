pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.js';

const dropZone = document.getElementById('dropZone');
const pdfInput = document.getElementById('pdfInput');
const statusEl = document.getElementById('status');
const summaryCards = document.getElementById('summaryCards');
const downloadBtn = document.getElementById('downloadPdfBtn');

let grayscaleBytes = null;
let outputFileName = 'grayscale.pdf';
let isProcessing = false;

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(2)} MB`;
}

function setStatus(message, color = '#334155') {
  statusEl.style.color = color;
  statusEl.textContent = message;
}

function canvasToPng(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (!blob) {
        reject(new Error('The browser could not encode a page image.'));
        return;
      }
      resolve(blob);
    }, 'image/png');
  });
}

dropZone.addEventListener('click', () => pdfInput.click());
dropZone.addEventListener('keydown', event => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    pdfInput.click();
  }
});
dropZone.addEventListener('dragover', event => {
  event.preventDefault();
  dropZone.classList.add('dragover');
});
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
dropZone.addEventListener('drop', event => {
  event.preventDefault();
  dropZone.classList.remove('dragover');
  if (event.dataTransfer.files[0]) convertFile(event.dataTransfer.files[0]);
});
pdfInput.addEventListener('change', event => {
  if (event.target.files[0]) convertFile(event.target.files[0]);
});

async function convertFile(file) {
  if (isProcessing) {
    setStatus('Wait for the current PDF conversion to finish before starting another.');
    return;
  }
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    setStatus('Please select a valid PDF file.', '#dc2626');
    return;
  }

  isProcessing = true;
  grayscaleBytes = null;
  pdfInput.value = '';
  outputFileName = file.name.replace(/\.pdf$/i, '-grayscale.pdf');
  downloadBtn.disabled = true;
  summaryCards.style.display = 'none';
  setStatus('Reading PDF locally…');

  let pdf = null;
  try {
    const sourceBytes = new Uint8Array(await file.arrayBuffer());
    pdf = await pdfjsLib.getDocument({ data: sourceBytes.slice() }).promise;
    const outputDocument = await PDFLib.PDFDocument.create();

    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      setStatus(`Converting page ${pageNumber} of ${pdf.numPages} to grayscale…`);
      const sourcePage = await pdf.getPage(pageNumber);
      const renderScale = 2;
      const renderViewport = sourcePage.getViewport({ scale: renderScale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(renderViewport.width);
      canvas.height = Math.ceil(renderViewport.height);
      const context = canvas.getContext('2d', { willReadFrequently: true });

      try {
        await sourcePage.render({ canvasContext: context, viewport: renderViewport }).promise;
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
        for (let index = 0; index < pixels.data.length; index += 4) {
          const gray = Math.round(
            0.299 * pixels.data[index] +
            0.587 * pixels.data[index + 1] +
            0.114 * pixels.data[index + 2]
          );
          pixels.data[index] = gray;
          pixels.data[index + 1] = gray;
          pixels.data[index + 2] = gray;
        }
        context.putImageData(pixels, 0, 0);

        const pngBlob = await canvasToPng(canvas);
        const image = await outputDocument.embedPng(new Uint8Array(await pngBlob.arrayBuffer()));
        const pageViewport = sourcePage.getViewport({ scale: 1 });
        const outputPage = outputDocument.addPage([pageViewport.width, pageViewport.height]);
        outputPage.drawImage(image, {
          x: 0,
          y: 0,
          width: pageViewport.width,
          height: pageViewport.height
        });
      } finally {
        sourcePage.cleanup();
        canvas.width = 0;
        canvas.height = 0;
      }
    }

    const renderedPdf = pdf;
    pdf = null;
    await renderedPdf.destroy();
    grayscaleBytes = await outputDocument.save({ useObjectStreams: true });
    document.getElementById('pageCount').textContent = String(outputDocument.getPageCount());
    document.getElementById('origSize').textContent = formatBytes(sourceBytes.byteLength);
    document.getElementById('newSize').textContent = formatBytes(grayscaleBytes.byteLength);
    summaryCards.style.display = 'flex';
    downloadBtn.disabled = false;
    setStatus('Grayscale conversion complete. Your PDF has been processed entirely in your browser.', '#16a34a');
  } catch (error) {
    console.error(error);
    setStatus(`Could not convert this PDF: ${error.message}`, '#dc2626');
  } finally {
    if (pdf) await pdf.destroy();
    isProcessing = false;
  }
}

downloadBtn.addEventListener('click', () => {
  if (!grayscaleBytes) return;
  const blob = new Blob([grayscaleBytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = outputFileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
