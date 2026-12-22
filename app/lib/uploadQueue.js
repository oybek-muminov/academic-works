// Keep the original path across retries, including lost acknowledgements.
export function makeBatch(files, prefix) {
  const batch = crypto.randomUUID()
  return files.map(file => ({
    file, batch, path: prefix + crypto.randomUUID() + '.' + file.name.split('.').pop().toLowerCase(),
    uploaded: false, attempted: false, done: false
  }))
}

export async function resumeBatch(queue, { exists, put, attach }) {
  for (const item of queue) {
    if (item.done) continue
    try {
      if (!(item.attempted && await exists(item))) {
        if (!item.uploaded) {
          await put(item)
          item.uploaded = true
        }
        item.attempted = true
        await attach(item)
      }
      item.done = true
    } catch (cause) {
      const done = queue.filter(entry => entry.done).length
      throw new Error(done + '/' + queue.length + ' ta fayl saqlandi. ' +
        item.file.name + ' uchun tasdiq olinmadi.', {cause})
    }
  }
}
