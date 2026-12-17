const pdfInput = document.getElementById('pdfInput'), statusDiv = document.getElementById('status');
const previewWrapper = document.getElementById('previewWrapper'), previewTable = document.getElementById('previewTable');
let rawRows = [], finalRows = [], isBankMode = true, currentFileBuffer = null, baseFileName = 'document';
pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.js';

function setStatus(msg, color = '#334155') { statusDiv.style.color = color; statusDiv.textContent = msg; }
function toggleAllButtons(on) {
  ['downloadExcelBtn','downloadCsvBtn','downloadWordBtn','downloadJpegBtn','downloadOfxBtn','downloadJsonBtn']
    .forEach(id => { const el = document.getElementById(id); if (el) el.disabled = !on; });
}
function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}
function renderAll() {
  if (!rawRows.length) return;
  const cards = document.getElementById('summaryCards');
  if (isBankMode) {
    const res = structureBankRows(rawRows);
    if (res.count > 0) {
      finalRows = res.rows; cards.style.display = 'flex';
      document.getElementById('statCount').textContent = res.count;
      document.getElementById('statDebit').textContent = res.totDeb.toFixed(2);
      document.getElementById('statCredit').textContent = res.totCred.toFixed(2);
      setStatus('Ready: Parsed ' + res.count + ' bank transactions.', '#16a34a');
    } else {
      finalRows = rawRows; cards.style.display = 'none';
      setStatus('No bank date rows matched; showing raw table (' + rawRows.length + ' rows).', '#d97706');
    }
  } else {
    finalRows = rawRows; cards.style.display = 'none';
    setStatus('Ready: Extracted ' + rawRows.length + ' raw rows.', '#16a34a');
  }
  previewTable.innerHTML = '';
  const hasHdr = isBankMode && finalRows[0][0] === '#';
  document.getElementById('rowCount').textContent = hasHdr ? finalRows.length - 1 : finalRows.length;
  finalRows.slice(0, 200).forEach((r, idx) => {
    const tr = document.createElement('tr');
    r.forEach(c => { const el = document.createElement(hasHdr && idx === 0 ? 'th' : 'td'); el.textContent = c; tr.appendChild(el); });
    previewTable.appendChild(tr);
  });
  previewWrapper.style.display = 'block';
  toggleAllButtons(true);
}
async function parsePdf(buffer, password = '') {
  setStatus('Reading PDF...'); toggleAllButtons(false); previewWrapper.style.display = 'none'; rawRows = [];
  try {
    const pdf = await pdfjsLib.getDocument({ data: buffer.slice(0), password }).promise;
    document.getElementById('passwordBox').style.display = 'none';
    for (let i = 1; i <= pdf.numPages; i++) {
      const content = await (await pdf.getPage(i)).getTextContent();
      const lines = {};
      content.items.forEach(it => { const y = Math.round(it.transform[5]/3)*3; (lines[y] = lines[y]||[]).push({x:it.transform[4], text:it.str.trim()}); });
      Object.keys(lines).sort((a,b)=>b-a).forEach(y => { const r = lines[y].sort((a,b)=>a.x-b.x).map(i=>i.text).filter(Boolean); if (r.length) rawRows.push(r); });
    }
    if (!rawRows.length) {
      setStatus('Scanned PDF detected. Running local OCR...', '#2563eb');
      rawRows = await runPdfOcr(pdf, m => setStatus(m, '#2563eb'));
    }
    rawRows.length ? renderAll() : setStatus('No text found in PDF.', '#dc2626');
  } catch (err) {
    if (err.name === 'PasswordException') { document.getElementById('passwordBox').style.display = 'flex'; setStatus('Password required or incorrect.', '#d97706'); }
    else setStatus('Error: ' + err.message, '#dc2626');
  }
}
const dz = document.getElementById('dropZone');
dz.onclick = () => pdfInput.click();
dz.ondragover = e => { e.preventDefault(); dz.classList.add('dragover'); };
dz.ondragleave = () => dz.classList.remove('dragover');
dz.ondrop = e => { e.preventDefault(); dz.classList.remove('dragover'); handleFile(e.dataTransfer.files[0]); };
pdfInput.onchange = e => handleFile(e.target.files[0]);
async function handleFile(f) { if (!f) return; baseFileName = f.name.replace(/\.pdf$/i,''); currentFileBuffer = await f.arrayBuffer(); parsePdf(currentFileBuffer); }
document.getElementById('unlockBtn').onclick = () => currentFileBuffer && parsePdf(currentFileBuffer, document.getElementById('pdfPassword').value);
document.querySelectorAll('input[name="parseMode"]').forEach(r => r.onchange = e => { isBankMode = e.target.value === 'bank'; renderAll(); });

document.getElementById('downloadExcelBtn').onclick = () => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(finalRows), 'Data'); triggerDownload(new Blob([XLSX.write(wb,{bookType:'xlsx',type:'array'})]), baseFileName + '.xlsx'); };
document.getElementById('downloadCsvBtn').onclick = () => triggerDownload(new Blob([XLSX.utils.sheet_to_csv(XLSX.utils.aoa_to_sheet(finalRows))],{type:'text/csv'}), baseFileName + '.csv');
document.getElementById('downloadOfxBtn').onclick = () => { try { const c = prompt('Currency (USD, EUR, GBP, INR):','USD'); if (c) downloadOfxFile(finalRows, baseFileName, c.toUpperCase()); } catch(e){ setStatus(e.message,'#dc2626'); } };
document.getElementById('downloadJsonBtn').onclick = () => downloadJsonFile(finalRows, baseFileName, isBankMode);


