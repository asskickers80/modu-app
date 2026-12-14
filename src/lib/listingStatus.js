import { listingClient } from './listingClient.js'

// Same caller shape; all managed transitions use current revision and request ID.
// Explicit legacy-positive rows retain the development compatibility update.
export async function updateListingStatus(listingId, next, options) {
  try { return { data: await listingClient.updateStatus(listingId, next, options), error: null } }
  catch (error) { return { error } }
}
export function softDeleteListing(listingId) { return updateListingStatus(listingId, 'deleted') }
