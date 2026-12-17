const dropZone = document.getElementById('dropZone');
const pdfInput = document.getElementById('pdfInput');
const fileListEl = document.getElementById('fileList');
const statusEl = document.getElementById('status');
const summaryCards = document.getElementById('summaryCards');
const mergeBtn = document.getElementById('mergeBtn');
const clearBtn = document.getElementById('clearBtn');

let pdfItems = [];
let dragSrcIndex = null;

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
  if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
});
pdfInput.addEventListener('change', (e) => {
  if (e.target.files.length) {
    addFiles(e.target.files);
    pdfInput.value = '';
  }
});

async function addFiles(fileList) {
  statusEl.style.color = '#334155';
  statusEl.textContent = 'Loading PDF files...';

  for (const file of fileList) {
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      continue;
    }
    try {
      const arrayBuffer = await file.arrayBuffer();
      const doc = await PDFLib.PDFDocument.load(arrayBuffer);
      pdfItems.push({
        id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
        name: file.name,
        size: arrayBuffer.byteLength,
        pageCount: doc.getPageCount(),
        bytes: arrayBuffer,
      });
    } catch (err) {
      console.error(err);
      statusEl.style.color = '#dc2626';
      statusEl.textContent = `Could not load "${file.name}". Make sure it is not password-protected.`;
    }
  }

  renderList();
  if (pdfItems.length > 0 && !statusEl.textContent.startsWith('Could not')) {
    statusEl.textContent = pdfItems.length < 2
      ? 'Add at least one more PDF file to merge.'
      : 'Ready to merge! Drag rows or use arrows to reorder.';
  }
}

function renderList() {
  fileListEl.innerHTML = '';
  let totalPages = 0;
  let totalSize = 0;

  pdfItems.forEach((item, index) => {
    totalPages += item.pageCount;
    totalSize += item.size;

    const li = document.createElement('li');
    li.className = 'file-item';
    li.draggable = true;

    li.innerHTML = `
      <div class="file-info">
        <span class="file-name">${index + 1}. ${escapeHtml(item.name)}</span>
        <span class="file-meta">${item.pageCount} page${item.pageCount === 1 ? '' : 's'} &bull; ${formatBytes(item.size)}</span>
      </div>
      <div class="file-actions">
        <button type="button" title="Move up" ${index === 0 ? 'disabled' : ''} data-action="up">&uarr;</button>
        <button type="button" title="Move down" ${index === pdfItems.length - 1 ? 'disabled' : ''} data-action="down">&darr;</button>
        <button type="button" class="remove-btn" title="Remove" data-action="remove">&times;</button>
      </div>
    `;

    li.querySelector('[data-action="up"]').addEventListener('click', () => moveItem(index, index - 1));
    li.querySelector('[data-action="down"]').addEventListener('click', () => moveItem(index, index + 1));
    li.querySelector('[data-action="remove"]').addEventListener('click', () => {
      pdfItems.splice(index, 1);
      renderList();
      if (pdfItems.length === 0) statusEl.textContent = '';
    });

    li.addEventListener('dragstart', () => {
      dragSrcIndex = index;
      li.classList.add('dragging');
    });
    li.addEventListener('dragend', () => li.classList.remove('dragging'));
    li.addEventListener('dragover', (e) => e.preventDefault());
    li.addEventListener('drop', (e) => {
      e.preventDefault();
      if (dragSrcIndex !== null && dragSrcIndex !== index) {
        moveItem(dragSrcIndex, index);
      }
    });

    fileListEl.appendChild(li);
  });

  if (pdfItems.length > 0) {
    document.getElementById('statFiles').textContent = pdfItems.length;
    document.getElementById('statPages').textContent = totalPages;
    document.getElementById('statSize').textContent = formatBytes(totalSize);
    summaryCards.style.display = 'flex';
    clearBtn.style.display = 'inline-block';
  } else {
    summaryCards.style.display = 'none';
    clearBtn.style.display = 'none';
  }

  mergeBtn.disabled = pdfItems.length < 2;
}

function moveItem(fromIndex, toIndex) {
  if (toIndex < 0 || toIndex >= pdfItems.length) return;
  const [moved] = pdfItems.splice(fromIndex, 1);
  pdfItems.splice(toIndex, 0, moved);
  renderList();
}

function escapeHtml(str) {
  return str.replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

clearBtn.addEventListener('click', () => {
  pdfItems = [];
  statusEl.textContent = '';
  renderList();
});

mergeBtn.addEventListener('click', async () => {
  if (pdfItems.length < 2) return;
  mergeBtn.disabled = true;
  statusEl.style.color = '#334155';
  statusEl.textContent = 'Merging PDFs...';

  try {
    const mergedDoc = await PDFLib.PDFDocument.create();

    for (let i = 0; i < pdfItems.length; i++) {
      statusEl.textContent = `Merging file ${i + 1} of ${pdfItems.length}: ${pdfItems[i].name}...`;
      const srcDoc = await PDFLib.PDFDocument.load(pdfItems[i].bytes);
      const copiedPages = await mergedDoc.copyPages(srcDoc, srcDoc.getPageIndices());
      copiedPages.forEach((page) => mergedDoc.addPage(page));
    }

    const mergedBytes = await mergedDoc.save();
    const blob = new Blob([mergedBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'merged-document.pdf';
    a.click();
    URL.revokeObjectURL(url);

    statusEl.style.color = '#16a34a';
    statusEl.textContent = `Merged ${pdfItems.length} PDFs (${mergedDoc.getPageCount()} total pages) successfully!`;
  } catch (err) {
    console.error(err);
    statusEl.style.color = '#dc2626';
    statusEl.textContent = 'Error merging PDFs. Please try again.';
  } finally {
    mergeBtn.disabled = pdfItems.length < 2;
  }
});
