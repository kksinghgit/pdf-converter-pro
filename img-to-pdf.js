const dropZone = document.getElementById('dropZone');
const imgInput = document.getElementById('imgInput');
const fileListEl = document.getElementById('fileList');
const statusEl = document.getElementById('status');
const summaryCards = document.getElementById('summaryCards');
const convertBtn = document.getElementById('convertBtn');
const clearBtn = document.getElementById('clearBtn');

let imageItems = [];
let dragSrcIndex = null;

const PAGE_SIZES = {
  a4: [595.28, 841.89],
  letter: [612, 792],
};

const formatBytes = (bytes) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(2)} MB`;
};

dropZone.addEventListener('click', () => imgInput.click());
dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('dragover'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('dragover');
  if (e.dataTransfer.files.length) addImages(e.dataTransfer.files);
});
imgInput.addEventListener('change', (e) => {
  if (e.target.files.length) {
    addImages(e.target.files);
    imgInput.value = '';
  }
});

async function addImages(fileList) {
  statusEl.style.color = '#334155';
  statusEl.textContent = 'Loading images...';

  for (const file of fileList) {
    if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp)$/i.test(file.name)) {
      continue;
    }
    try {
      const normalized = await normalizeImage(file);
      imageItems.push({
        id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
        name: file.name,
        size: file.size,
        width: normalized.width,
        height: normalized.height,
        mime: normalized.mime,
        bytes: normalized.bytes,
        previewUrl: normalized.previewUrl,
      });
    } catch (err) {
      console.error(err);
      statusEl.style.color = '#dc2626';
      statusEl.textContent = `Could not read "${file.name}".`;
    }
  }

  renderList();
  if (imageItems.length > 0 && !statusEl.textContent.startsWith('Could not')) {
    statusEl.textContent = 'Ready! Drag rows or use arrows to reorder pages before creating PDF.';
  }
}

// Normalizes EXIF orientation and converts WebP to JPEG/PNG for pdf-lib compatibility
function normalizeImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);

      const isPng = file.type === 'image/png' || file.name.toLowerCase().endsWith('.png');
      const targetMime = isPng ? 'image/png' : 'image/jpeg';

      canvas.toBlob(async (blob) => {
        if (!blob) {
          URL.revokeObjectURL(url);
          reject(new Error('Canvas encoding failed'));
          return;
        }
        const bytes = await blob.arrayBuffer();
        resolve({
          width: img.naturalWidth,
          height: img.naturalHeight,
          mime: targetMime,
          bytes,
          previewUrl: url,
        });
      }, targetMime, 0.9);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image load error'));
    };
    img.src = url;
  });
}

function renderList() {
  fileListEl.innerHTML = '';
  let totalSize = 0;

  imageItems.forEach((item, index) => {
    totalSize += item.size;

    const li = document.createElement('li');
    li.className = 'file-item';
    li.draggable = true;

    li.innerHTML = `
      <div class="item-left">
        <img class="thumb" src="${item.previewUrl}" alt="" />
        <div class="file-info">
          <span class="file-name">${index + 1}. ${escapeHtml(item.name)}</span>
          <span class="file-meta">${item.width}&times;${item.height} px &bull; ${formatBytes(item.size)}</span>
        </div>
      </div>
      <div class="file-actions">
        <button type="button" title="Move up" ${index === 0 ? 'disabled' : ''} data-action="up">&uarr;</button>
        <button type="button" title="Move down" ${index === imageItems.length - 1 ? 'disabled' : ''} data-action="down">&darr;</button>
        <button type="button" class="remove-btn" title="Remove" data-action="remove">&times;</button>
      </div>
    `;

    li.querySelector('[data-action="up"]').addEventListener('click', () => moveItem(index, index - 1));
    li.querySelector('[data-action="down"]').addEventListener('click', () => moveItem(index, index + 1));
    li.querySelector('[data-action="remove"]').addEventListener('click', () => {
      URL.revokeObjectURL(item.previewUrl);
      imageItems.splice(index, 1);
      renderList();
      if (imageItems.length === 0) statusEl.textContent = '';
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

  if (imageItems.length > 0) {
    document.getElementById('statFiles').textContent = imageItems.length;
    document.getElementById('statSize').textContent = formatBytes(totalSize);
    summaryCards.style.display = 'flex';
    clearBtn.style.display = 'inline-block';
  } else {
    summaryCards.style.display = 'none';
    clearBtn.style.display = 'none';
  }

  convertBtn.disabled = imageItems.length === 0;
}

function moveItem(fromIndex, toIndex) {
  if (toIndex < 0 || toIndex >= imageItems.length) return;
  const [moved] = imageItems.splice(fromIndex, 1);
  imageItems.splice(toIndex, 0, moved);
  renderList();
}

function escapeHtml(str) {
  return str.replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

clearBtn.addEventListener('click', () => {
  imageItems.forEach((item) => URL.revokeObjectURL(item.previewUrl));
  imageItems = [];
  statusEl.textContent = '';
  renderList();
});

convertBtn.addEventListener('click', async () => {
  if (!imageItems.length) return;
  const layout = document.querySelector('input[name="pageLayout"]:checked').value;
  convertBtn.disabled = true;
  statusEl.style.color = '#334155';
  statusEl.textContent = 'Building PDF...';

  try {
    const pdfDoc = await PDFLib.PDFDocument.create();

    for (let i = 0; i < imageItems.length; i++) {
      const item = imageItems[i];
      statusEl.textContent = `Embedding image ${i + 1} of ${imageItems.length}: ${item.name}...`;

      const embeddedImg = item.mime === 'image/png'
        ? await pdfDoc.embedPng(item.bytes)
        : await pdfDoc.embedJpg(item.bytes);

      if (layout === 'original') {
        const page = pdfDoc.addPage([item.width, item.height]);
        page.drawImage(embeddedImg, { x: 0, y: 0, width: item.width, height: item.height });
      } else {
        const [baseW, baseH] = PAGE_SIZES[layout];
        // Auto-match portrait/landscape orientation to image aspect ratio
        const isLandscape = item.width > item.height;
        const pageW = isLandscape ? baseH : baseW;
        const pageH = isLandscape ? baseW : baseH;
        const margin = 24;

        const maxW = pageW - margin * 2;
        const maxH = pageH - margin * 2;
        const scale = Math.min(maxW / item.width, maxH / item.height);
        const drawW = item.width * scale;
        const drawH = item.height * scale;

        const page = pdfDoc.addPage([pageW, pageH]);
        page.drawImage(embeddedImg, {
          x: (pageW - drawW) / 2,
          y: (pageH - drawH) / 2,
          width: drawW,
          height: drawH,
        });
      }
    }

    const pdfBytes = await pdfDoc.save();
    const blob = new Blob([pdfBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'images-combined.pdf';
    a.click();
    URL.revokeObjectURL(url);

    statusEl.style.color = '#16a34a';
    statusEl.textContent = `Created PDF from ${imageItems.length} image${imageItems.length === 1 ? '' : 's'} successfully!`;
  } catch (err) {
    console.error(err);
    statusEl.style.color = '#dc2626';
    statusEl.textContent = 'Error creating PDF. Please try again.';
  } finally {
    convertBtn.disabled = imageItems.length === 0;
  }
});
