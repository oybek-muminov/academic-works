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

// Only a confirmed SQL rollback allows removal. A lost acknowledgement can
// mean that the record is already committed and uses this exact object.
export async function discardRejected(bucket, path, error) {
  if (!path || !/^(22|23|42|P0)[A-Z0-9]{3}$/.test(error?.code || '')) return false
  try {
    const result = await bucket.remove([path])
    return !result.error && !!result.data?.length
  } catch {
    return false
  }
}

export function validate(list){
 for(const file of list){
  if(!/[.](pdf|docx|jpg|jpeg|png|webp|gif)$/i.test(file.name))throw Error(file.name+' — bu format qo‘llanmaydi. PDF, DOCX, JPG, PNG, WebP yoki GIF tanlang.')
  if(file.size>20971520)throw Error(file.name+' — hajmi 20 MB dan oshgan.')
  if(!file.size)throw Error(file.name+' — fayl bo‘sh.')
 }
}
