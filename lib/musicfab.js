// Optional main Spotify API. Disabled unless MUSICFAB_API is set -> .spotify falls back to lib/aio.
const axios = require('axios')
async function musicFab(url) {
  const api = process.env.MUSICFAB_API
  if (!api) return null
  try {
    const r = await axios.get(api, { params: { url }, timeout: 60000 })
    return r.data
  } catch { return null }
}
module.exports = { musicFab }
