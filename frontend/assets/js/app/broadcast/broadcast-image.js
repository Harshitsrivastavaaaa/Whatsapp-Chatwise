// --- Broadcast Image ---
let bulkImageId = null;
let bulkImageUrl = null;

function showBulkImageError(message) {
  bulkImageError.textContent = message;
  bulkImageError.classList.toggle('hidden', !message);
}

function clearBulkImage() {
  bulkImageId = null;
  if (bulkImageUrl?.startsWith('blob:')) URL.revokeObjectURL(bulkImageUrl);
  bulkImageUrl = null;
  bulkImageChosen.classList.add('hidden');
  bulkImageDrop.classList.remove('hidden');
  bulkPreviewImage.classList.add('hidden');
  bulkPreviewImage.removeAttribute('src');
}

function showBulkImage(image, url) {
  bulkImageId = image.id;
  bulkImageUrl = url;
  bulkImageThumb.src = url;
  bulkPreviewImage.src = url;
  bulkPreviewImage.classList.remove('hidden');
  bulkImageName.textContent = image.name;
  bulkImageSize.textContent = `${(image.bytes / 1024 / 1024).toFixed(2)} MB`;
  bulkImageChosen.classList.remove('hidden');
  bulkImageDrop.classList.add('hidden');
}

// The image is kept on disk, so bring it back after a refresh or restart
async function restoreBulkImage() {
  try {
    const { image } = await (await fetch('/api/bulk/image')).json();
    if (image) showBulkImage(image, `/api/bulk/image/file?id=${encodeURIComponent(image.id)}`);
  } catch {}
}

async function chooseBulkImage(file) {
  if (!file) return;
  showBulkImageError('');
  startBulkBtn.disabled = true;
  try {
    const res = await fetch(`/api/bulk/image?name=${encodeURIComponent(file.name)}`, {
      method: 'POST',
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
      body: file
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error);

    clearBulkImage();
    showBulkImage(body.image, URL.createObjectURL(file));
  } catch (err) {
    showBulkImageError(err.message);
  } finally {
    startBulkBtn.disabled = false;
  }
}

bulkImageInput?.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  chooseBulkImage(file);
});

bulkImageRemoveBtn?.addEventListener('click', async () => {
  clearBulkImage();
  showBulkImageError('');
  await fetch('/api/bulk/image', { method: 'DELETE' }).catch(() => {});
});

for (const type of ['dragenter', 'dragover']) {
  bulkImageDrop?.addEventListener(type, (e) => {
    e.preventDefault();
    bulkImageDrop.classList.add('dragging');
  });
}
bulkImageDrop?.addEventListener('dragleave', () => bulkImageDrop.classList.remove('dragging'));
bulkImageDrop?.addEventListener('drop', (e) => {
  e.preventDefault();
  bulkImageDrop.classList.remove('dragging');
  chooseBulkImage(e.dataTransfer.files?.[0]);
});
