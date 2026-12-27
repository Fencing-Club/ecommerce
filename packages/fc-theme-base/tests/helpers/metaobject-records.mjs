// The metaobject entries a content pack's manifest installs, as Liquid reads them: each entry is
// `{ system: { type, handle, url }, <field>: { value } }`, with its references to other entries and to files resolved.
// The size chart tests and the stories both build the store's size charts from it.

/**
 * @param {{ resources: { key: string, kind: string, data: { type: string, handle: string, fields: object } }[] }} manifest
 * @param {(name: string) => object} file The image a file reference gives, by the name after `image.`.
 * @returns {Map<string, object>} The entries by resource key, such as `chart.masks`.
 */
export function metaobjectRecords(manifest, file) {
  const records = new Map();
  const resources = manifest.resources.filter((resource) => resource.kind === 'metaobject');
  for (const { key, data } of resources) {
    records.set(key, {
      system: { type: data.type, handle: data.handle, url: data.type === 'size_chart' ? `/pages/size-charts/${data.handle}` : undefined },
    });
  }
  const resolve = (value) => {
    if (Array.isArray(value)) return value.map(resolve);
    if (value && typeof value === 'object' && value.$ref) {
      return value.$ref.startsWith('image.') ? file(value.$ref.slice('image.'.length)) : records.get(value.$ref);
    }
    return value;
  };
  for (const { key, data } of resources) {
    const record = records.get(key);
    for (const [field, value] of Object.entries(data.fields)) record[field] = { value: resolve(value) };
  }
  return records;
}
