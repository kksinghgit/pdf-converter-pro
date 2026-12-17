function toOfxDate(d) {
  const s = String(d || '').trim(), a = s.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})$/);
  if (a) return (a[3].length===2?'20'+a[3]:a[3]) + a[2].padStart(2,'0') + a[1].padStart(2,'0') + '120000';
  return new Date().toISOString().slice(0,10).replace(/-/g,'') + '120000';
}
function downloadOfxFile(rows, name, curr='USD') {
  if (!rows || rows.length <= 1) throw new Error('Use Smart Bank Statement mode with parsed rows.');
  let txns = '';
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i], deb = Number(r[4])||0, cred = Number(r[5])||0;
    if (!deb && !cred) continue;
    const dt = toOfxDate(r[1]), memo = String(r[2]||'Txn').replace(/[<>&]/g,'');
    txns += `<STMTTRN><TRNTYPE>${deb>0?'DEBIT':'CREDIT'}</TRNTYPE><DTPOSTED>${dt}</DTPOSTED><TRNAMT>${deb>0?-deb.toFixed(2):cred.toFixed(2)}</TRNAMT><FITID>${dt.slice(0,8)}_${i}</FITID><NAME>${memo.slice(0,32)}</NAME></STMTTRN>`;
  }
  const hdr = 'OFXHEADER:100\nDATA:OFXSGML\nVERSION:102\nSECURITY:NONE\nENCODING:UTF-8\n\n';
  const body = `<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>${curr}</CURDEF><BANKTRANLIST>${txns}</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
  triggerDownload(new Blob([hdr + body], {type:'application/x-ofx'}), name + '.ofx');
}
function downloadJsonFile(rows, name) {
  triggerDownload(new Blob([JSON.stringify(rows, null, 2)], {type:'application/json'}), name + '.json');
}


