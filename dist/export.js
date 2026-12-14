function downloadWordFile(rows, baseName, isBank) {
  let tableHtml = '<table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;font-family:Calibri,Arial,sans-serif;font-size:11pt;width:100%;">';
  rows.forEach((row, idx) => {
    const tag = (isBank && idx === 0) ? 'th' : 'td';
    const bg = (isBank && idx === 0) ? 'background:#f1f5f9;font-weight:bold;' : '';
    tableHtml += '<tr>';
    row.forEach(cell => {
      const safe = String(cell ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      tableHtml += `<${tag} style="${bg}">${safe}</${tag}>`;
    });
    tableHtml += '</tr>';
  });
  tableHtml += '</table>';

  const docHtml = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://w3.org"><head><meta charset="utf-8"><title>${baseName}</title></head><body><h2>${baseName}</h2>${tableHtml}</body></html>`;
  const blob = new Blob(['\ufeff', docHtml], { type: 'application/msword' });
  triggerDownload(blob, baseName + '.doc');
}

async function downloadJpegFiles(buffer, password, baseName, onProgress) {
  const pdf = await pdfjsLib.getDocument({ data: buffer.slice(0), password: password }).promise;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  if (pdf.numPages === 1) {
    onProgress('Rendering JPEG image...');
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale: 2.0 });
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: viewport }).promise;

    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    triggerDownload(blob, baseName + '.jpg');
    onProgress('Downloaded ' + baseName + '.jpg');
    return;
  }

  const zip = new JSZip();
  const padLen = String(pdf.numPages).length;

  for (let i = 1; i <= pdf.numPages; i++) {
    onProgress('Rendering & zipping page ' + i + ' of ' + pdf.numPages + '...');
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: 2.0 });
    canvas.width = viewport.width;
    canvas.height = viewport.height;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: viewport }).promise;

    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    const pageNum = String(i).padStart(padLen, '0');
    zip.file(`${baseName}_page_${pageNum}.jpg`, blob);
  }

  onProgress('Compressing ZIP archive...');
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  triggerDownload(zipBlob, baseName + '_images.zip');
  onProgress('Downloaded ' + baseName + '_images.zip (' + pdf.numPages + ' pages).');
}

function toOfxDate(dateStr) {
  const months = { JAN:'01', FEB:'02', MAR:'03', APR:'04', MAY:'05', JUN:'06', JUL:'07', AUG:'08', SEP:'09', OCT:'10', NOV:'11', DEC:'12' };
  const s = String(dateStr || '').trim();
  const m1 = s.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})$/);
  if (m1) {
    const dd = m1[1].padStart(2, '0');
    const mm = m1[2].padStart(2, '0');
    const yyyy = m1[3].length === 2 ? '20' + m1[3] : m1[3];
    return yyyy + mm + dd + '120000';
  }
  const m2 = s.match(/^(\d{1,2})[\s\-]([A-Za-z]{3})[\s\-](\d{2,4})$/);
  if (m2) {
    const dd = m2[1].padStart(2, '0');
    const mm = months[m2[2].toUpperCase()] || '01';
    const yyyy = m2[3].length === 2 ? '20' + m2[3] : m2[3];
    return yyyy + mm + dd + '120000';
  }
  return new Date().toISOString().slice(0, 10).replace(/-/g, '') + '120000';
}

function escapeOfx(str) {
  return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function downloadOfxFile(rows, baseName, currency = 'USD') {
  if (!rows || rows.length <= 1) throw new Error('Switch to Smart Bank Statement mode with parsed transactions first.');

  let trnList = '';
  let minDate = '99999999120000';
  let maxDate = '00000000120000';
  let closingBal = '0.00';

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const dt = toOfxDate(r[1]);
    if (dt < minDate) minDate = dt;
    if (dt > maxDate) maxDate = dt;

    const memo = escapeOfx(r[2] || 'Bank Transaction');
    const debit = Number(r[4]) || 0;
    const credit = Number(r[5]) || 0;
    if (r[6] !== '' && r[6] !== undefined) closingBal = Number(r[6]).toFixed(2);
    if (debit === 0 && credit === 0) continue;

    const trnType = debit > 0 ? 'DEBIT' : 'CREDIT';
    const trnAmt = debit > 0 ? (-debit).toFixed(2) : credit.toFixed(2);
    const fitId = dt.slice(0, 8) + '_' + i;

    trnList += `
          <STMTTRN>
            <TRNTYPE>${trnType}</TRNTYPE>
            <DTPOSTED>${dt}</DTPOSTED>
            <TRNAMT>${trnAmt}</TRNAMT>
            <FITID>${fitId}</FITID>
            <NAME>${memo.slice(0, 32)}</NAME>
            <MEMO>${memo}</MEMO>
          </STMTTRN>`;
  }

  const nowStr = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const ofx = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
SECURITY:NONE
ENCODING:UTF-8
CHARSET:NONE
COMPRESSION:NONE
OLDFILEUID:NONE
NEWFILEUID:NONE

<OFX>
  <SIGNONMSGSRSV1>
    <SONRS>
      <STATUS><CODE>0</CODE><SEVERITY>INFO</SEVERITY></STATUS>
      <DTSERVER>${nowStr}</DTSERVER>
      <LANGUAGE>ENG</LANGUAGE>
    </SONRS>
  </SIGNONMSGSRSV1>
  <BANKMSGSRSV1>
    <STMTTRNRS>
      <TRNUID>1</TRNUID>
      <STATUS><CODE>0</CODE><SEVERITY>INFO</SEVERITY></STATUS>
      <STMTRS>
        <CURDEF>${escapeOfx(currency)}</CURDEF>
        <BANKACCTFROM>
          <BANKID>000000000</BANKID>
          <ACCTID>${escapeOfx(baseName)}</ACCTID>
          <ACCTTYPE>CHECKING</ACCTTYPE>
        </BANKACCTFROM>
        <BANKTRANLIST>
          <DTSTART>${minDate === '99999999120000' ? nowStr : minDate}</DTSTART>
          <DTEND>${maxDate === '00000000120000' ? nowStr : maxDate}</DTEND>${trnList}
        </BANKTRANLIST>
        <LEDGERBAL>
          <BALAMT>${closingBal}</BALAMT>
          <DTASOF>${nowStr}</DTASOF>
        </LEDGERBAL>
      </STMTRS>
    </STMTTRNRS>
  </BANKMSGSRSV1>
</OFX>`;

  const blob = new Blob([ofx], { type: 'application/x-ofx;charset=utf-8;' });
  triggerDownload(blob, baseName + '.ofx');
}

function downloadJsonFile(rows, baseName, isBank) {
  let payload;
  if (isBank && rows.length > 1) {
    const headers = rows[0];
    payload = rows.slice(1).map(row => {
      const obj = {};
      headers.forEach((h, idx) => { obj[h] = row[idx] ?? ''; });
      return obj;
    });
  } else {
    payload = rows;
  }
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
  triggerDownload(blob, baseName + '.json');
}
