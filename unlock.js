pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.js';

const dropZone = document.getElementById('dropZone');
const pdfInput = document.getElementById('pdfInput');
const unlockPanel = document.getElementById('unlockPanel');
const pdfPassword = document.getElementById('pdfPassword');
const togglePwBtn = document.getElementById('togglePwBtn');
const unlockBtn = document.getElementById('unlockBtn');
const statusEl = document.getElementById('status');
const summaryCards = document.getElementById('summaryCards');
const downloadAgainBtn = document.getElementById('downloadAgainBtn');

let rawBytes = null;
let currentFileName = 'document.pdf';
let unlockedBytes = null;
let unlockedFileName = 'document-unlocked.pdf';

dropZone.addEventListener('click', () => pdfInput.click());
dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('dragover'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('dragover');
  if (e.dataTransfer.files[0]) selectPdf(e.dataTransfer.files[0]);
});
pdfInput.addEventListener('change', (e) => {
  if (e.target.files[0]) selectPdf(e.target.files[0]);
});

togglePwBtn.addEventListener('click', () => {
  const isHidden = pdfPassword.type === 'password';
  pdfPassword.type = isHidden ? 'text' : 'password';
  togglePwBtn.textContent = isHidden ? 'Hide' : 'Show';
});

pdfPassword.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') unlockBtn.click();
});

async function selectPdf(file) {
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    statusEl.style.color = '#dc2626';
    statusEl.textContent = 'Please select a valid PDF file.';
    return;
  }

  rawBytes = await file.arrayBuffer();
  currentFileName = file.name;
  unlockedBytes = null;
  downloadAgainBtn.style.display = 'none';
  summaryCards.style.display = 'none';
  pdfPassword.value = '';

  // Check if PDF is already unlocked (no open password)
  try {
    const testDoc = await PDFLib.PDFDocument.load(rawBytes);
    // It opened without a password! Save a clean unrestricted copy directly.
    const cleanBytes = await testDoc.save();
    unlockedBytes = cleanBytes;
    unlockedFileName = currentFileName.replace(/\.pdf$/i, '-unlocked.pdf');

    unlockPanel.style.display = 'none';
    document.getElementById('statFile').textContent = currentFileName;
    document.getElementById('statPages').textContent = testDoc.getPageCount();
    summaryCards.style.display = 'flex';
    downloadAgainBtn.style.display = 'inline-block';
    statusEl.style.color = '#16a34a';
    statusEl.textContent = 'This PDF has no open password (any copy/print restrictions have been cleared).';
    triggerDownload(unlockedBytes, unlockedFileName);
  } catch (err) {
    // Password required
    unlockPanel.style.display = 'block';
    statusEl.style.color = '#334155';
    statusEl.textContent = `"${currentFileName}" is password-protected. Enter its password above to unlock.`;
    pdfPassword.focus();
  }
}

unlockBtn.addEventListener('click', async () => {
  if (!rawBytes) return;
  const password = pdfPassword.value;
  if (!password) {
    statusEl.style.color = '#dc2626';
    statusEl.textContent = 'Please enter the PDF password.';
    pdfPassword.focus();
    return;
  }

  unlockBtn.disabled = true;
  statusEl.style.color = '#334155';
  statusEl.textContent = 'Unlocking PDF locally...';

  try {
    // Open encrypted PDF using pdf.js with the user's password
    const loadingTask = pdfjsLib.getDocument({
      data: rawBytes.slice(0),
      password,
    });
    const pdf = await loadingTask.promise;
    const totalPages = pdf.numPages;

    const outDoc = await PDFLib.PDFDocument.create();

    for (let i = 1; i <= totalPages; i++) {
      statusEl.textContent = `Decrypting & rebuilding page ${i} of ${totalPages}...`;
      const page = await pdf.getPage(i);
      const scale = 2.0; // Crisp 144+ DPI output so text & numbers stay sharp
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;

      const jpgDataUrl = canvas.toDataURL('image/jpeg', 0.92);
      const jpgImage = await outDoc.embedJpg(jpgDataUrl);

      const origViewport = page.getViewport({ scale: 1.0 });
      const outPage = outDoc.addPage([origViewport.width, origViewport.height]);
      outPage.drawImage(jpgImage, {
        x: 0,
        y: 0,
        width: origViewport.width,
        height: origViewport.height,
      });
      page.cleanup();
    }

    unlockedBytes = await outDoc.save({ useObjectStreams: true });
    unlockedFileName = currentFileName.replace(/\.pdf$/i, '-unlocked.pdf');

    document.getElementById('statFile').textContent = unlockedFileName;
    document.getElementById('statPages').textContent = totalPages;
    summaryCards.style.display = 'flex';
    downloadAgainBtn.style.display = 'inline-block';
    statusEl.style.color = '#16a34a';
    statusEl.textContent = 'PDF unlocked permanently! Your password-free PDF has been downloaded.';
    triggerDownload(unlockedBytes, unlockedFileName);
  } catch (err) {
    console.error(err);
    statusEl.style.color = '#dc2626';
    if (err && err.name === 'PasswordException') {
      statusEl.textContent = 'Incorrect password. Please check the password and try again.';
    } else {
      statusEl.textContent = 'Could not unlock this PDF. Please verify the password and file.';
    }
  } finally {
    unlockBtn.disabled = false;
  }
});

downloadAgainBtn.addEventListener('click', () => {
  if (unlockedBytes) triggerDownload(unlockedBytes, unlockedFileName);
});

function triggerDownload(bytes, filename) {
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
