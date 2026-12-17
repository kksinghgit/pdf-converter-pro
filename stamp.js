const dropZone = document.getElementById('dropZone');
const pdfInput = document.getElementById('pdfInput');
const statusEl = document.getElementById('status');
const summaryCards = document.getElementById('summaryCards');
const stampBtn = document.getElementById('stampBtn');
const opacitySlider = document.getElementById('watermarkOpacity');
const opacityVal = document.getElementById('opacityVal');

let loadedBytes = null;
let loadedFileName = 'document.pdf';
let pageCount = 0;

opacitySlider.addEventListener('input', () => {
  opacityVal.textContent = `${opacitySlider.value}%`;
});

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
  statusEl.textContent = 'Reading PDF...';
  stampBtn.disabled = true;

  try {
    const buffer = await file.arrayBuffer();
    const doc = await PDFLib.PDFDocument.load(buffer);
    loadedBytes = buffer;
    loadedFileName = file.name;
    pageCount = doc.getPageCount();

    document.getElementById('statFile').textContent = file.name;
    document.getElementById('statPages').textContent = pageCount;
    summaryCards.style.display = 'flex';
    statusEl.style.color = '#16a34a';
    statusEl.textContent = 'PDF loaded! Configure your options above and click Apply & Download PDF.';
    stampBtn.disabled = false;
  } catch (err) {
    console.error(err);
    loadedBytes = null;
    summaryCards.style.display = 'none';
    statusEl.style.color = '#dc2626';
    statusEl.textContent = 'Could not load PDF. If it is password-protected, unlock it first.';
  }
}

stampBtn.addEventListener('click', async () => {
  if (!loadedBytes) return;

  const usePageNum = document.getElementById('enablePageNum').checked;
  const useWatermark = document.getElementById('enableWatermark').checked;
  const wmText = document.getElementById('watermarkText').value.trim();

  if (!usePageNum && (!useWatermark || !wmText)) {
    statusEl.style.color = '#dc2626';
    statusEl.textContent = 'Enable Page Numbers or enter Watermark text before applying.';
    return;
  }

  stampBtn.disabled = true;
  statusEl.style.color = '#334155';
  statusEl.textContent = 'Stamping PDF pages...';

  try {
    const pdfDoc = await PDFLib.PDFDocument.load(loadedBytes);
    const fontRegular = await pdfDoc.embedFont(PDFLib.StandardFonts.Helvetica);
    const fontBold = await pdfDoc.embedFont(PDFLib.StandardFonts.HelveticaBold);

    const pages = pdfDoc.getPages();
    const total = pages.length;

    const numFormat = document.getElementById('pageNumFormat').value;
    const numPos = document.getElementById('pageNumPos').value;
    const startNum = Math.max(1, parseInt(document.getElementById('startNum').value, 10) || 1);

    const opacity = (parseInt(opacitySlider.value, 10) || 25) / 100;
    const colorChoice = document.getElementById('watermarkColor').value;
    const wmColor = colorChoice === 'red'
      ? PDFLib.rgb(0.82, 0.15, 0.15)
      : colorChoice === 'blue'
        ? PDFLib.rgb(0.12, 0.35, 0.78)
        : PDFLib.rgb(0.4, 0.42, 0.45);

    pages.forEach((page, idx) => {
      const { width, height } = page.getSize();

      // 1. Draw diagonal watermark
      if (useWatermark && wmText) {
        const diag = Math.hypot(width, height);
        const fontSize = Math.max(24, Math.min(72, (diag * 0.55) / Math.max(4, wmText.length * 0.6)));
        const textWidth = fontBold.widthOfTextAtSize(wmText, fontSize);
        const angleRad = Math.atan2(height, width);
        const angleDeg = (angleRad * 180) / Math.PI;

        const cx = width / 2;
        const cy = height / 2;
        const x = cx - (textWidth / 2) * Math.cos(angleRad);
        const y = cy - (textWidth / 2) * Math.sin(angleRad);

        page.drawText(wmText, {
          x,
          y,
          size: fontSize,
          font: fontBold,
          color: wmColor,
          opacity,
          rotate: PDFLib.degrees(angleDeg),
        });
      }

      // 2. Draw page number
      if (usePageNum) {
        const displayNum = idx + startNum;
        const displayTotal = total + startNum - 1;
        let label = `Page ${displayNum} of ${displayTotal}`;
        if (numFormat === 'num-only') label = `${displayNum}`;
        if (numFormat === 'slash') label = `${displayNum} / ${displayTotal}`;

        const fontSize = 10;
        const labelW = fontRegular.widthOfTextAtSize(label, fontSize);
        const margin = 28;

        let x = width - labelW - margin;
        let y = margin;

        if (numPos === 'bottom-center') { x = (width - labelW) / 2; y = margin; }
        else if (numPos === 'bottom-left') { x = margin; y = margin; }
        else if (numPos === 'top-right') { x = width - labelW - margin; y = height - margin - fontSize; }
        else if (numPos === 'top-center') { x = (width - labelW) / 2; y = height - margin - fontSize; }

        page.drawText(label, {
          x,
          y,
          size: fontSize,
          font: fontRegular,
          color: PDFLib.rgb(0.2, 0.22, 0.26),
        });
      }
    });

    const outBytes = await pdfDoc.save();
    const blob = new Blob([outBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = loadedFileName.replace(/\.pdf$/i, '-stamped.pdf');
    a.click();
    URL.revokeObjectURL(url);

    statusEl.style.color = '#16a34a';
    statusEl.textContent = `Stamped ${total} page(s) and downloaded PDF successfully!`;
  } catch (err) {
    console.error(err);
    statusEl.style.color = '#dc2626';
    statusEl.textContent = 'Error stamping PDF. Please try again.';
  } finally {
    stampBtn.disabled = false;
  }
});
