const dropZone = document.getElementById('dropZone');
const pdfInput = document.getElementById('pdfInput');
const statusEl = document.getElementById('status');
const metaBox = document.getElementById('metaBox');
const metaTable = document.getElementById('metaTable');
const processBtn = document.getElementById('processBtn');

let loadedBytes = null;
let loadedFileName = 'document.pdf';

dropZone.addEventListener('click', () => pdfInput.click());
dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('dragover'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('dragover');
  if (e.dataTransfer.files[0]) inspectPdf(e.dataTransfer.files[0]);
});
pdfInput.addEventListener('change', (e) => {
  if (e.target.files[0]) inspectPdf(e.target.files[0]);
});

async function inspectPdf(file) {
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    statusEl.style.color = '#dc2626';
    statusEl.textContent = 'Please select a valid PDF file.';
    return;
  }

  statusEl.style.color = '#334155';
  statusEl.textContent = 'Inspecting PDF forms and metadata...';
  processBtn.disabled = true;

  try {
    const buffer = await file.arrayBuffer();
    const doc = await PDFLib.PDFDocument.load(buffer);
    loadedBytes = buffer;
    loadedFileName = file.name;

    let fieldCount = 0;
    try {
      fieldCount = doc.getForm().getFields().length;
    } catch (_) {
      fieldCount = 0;
    }

    const rows = [
      ['Pages', doc.getPageCount()],
      ['Interactive Form Fields', fieldCount > 0 ? `${fieldCount} fillable field(s) found` : 'None (0 fields)'],
      ['Title', doc.getTitle() || '(Empty)'],
      ['Author', doc.getAuthor() || '(Empty)'],
      ['Subject', doc.getSubject() || '(Empty)'],
      ['Creator App', doc.getCreator() || '(Empty)'],
      ['PDF Producer', doc.getProducer() || '(Empty)'],
    ];

    metaTable.innerHTML = rows
      .map(([k, v]) => `<tr><td>${k}</td><td>${String(v).replace(/</g, '&lt;')}</td></tr>`)
      .join('');

    metaBox.style.display = 'block';
    processBtn.disabled = false;
    statusEl.style.color = '#16a34a';
    statusEl.textContent = 'PDF inspected! Click below to lock form fields and scrub metadata.';
  } catch (err) {
    console.error(err);
    metaBox.style.display = 'none';
    statusEl.style.color = '#dc2626';
    statusEl.textContent = 'Could not read PDF. If it is password-protected, unlock it first.';
  }
}

processBtn.addEventListener('click', async () => {
  if (!loadedBytes) return;

  const doFlatten = document.getElementById('optFlatten').checked;
  const doCleanMeta = document.getElementById('optCleanMeta').checked;

  if (!doFlatten && !doCleanMeta) {
    statusEl.style.color = '#dc2626';
    statusEl.textContent = 'Select at least one option (Flatten Form Fields or Strip Hidden Metadata).';
    return;
  }

  processBtn.disabled = true;
  statusEl.style.color = '#334155';
  statusEl.textContent = 'Flattening & cleaning PDF...';

  try {
    const pdfDoc = await PDFLib.PDFDocument.load(loadedBytes);

    if (doFlatten) {
      try {
        const form = pdfDoc.getForm();
        form.flatten();
      } catch (_) {
        // Document has no AcroForm; safe to continue
      }
    }

    if (doCleanMeta) {
      pdfDoc.setTitle('');
      pdfDoc.setAuthor('');
      pdfDoc.setSubject('');
      pdfDoc.setKeywords([]);
      pdfDoc.setProducer('');
      pdfDoc.setCreator('');
    }

    const outBytes = await pdfDoc.save({ useObjectStreams: true });
    const blob = new Blob([outBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = loadedFileName.replace(/\.pdf$/i, '-clean.pdf');
    a.click();
    URL.revokeObjectURL(url);

    statusEl.style.color = '#16a34a';
    statusEl.textContent = 'Done! Flattened & cleaned PDF downloaded successfully.';
  } catch (err) {
    console.error(err);
    statusEl.style.color = '#dc2626';
    statusEl.textContent = 'Error processing PDF. Please try again.';
  } finally {
    processBtn.disabled = false;
  }
});
