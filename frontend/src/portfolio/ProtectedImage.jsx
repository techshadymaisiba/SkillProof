import { useEffect } from 'react'

import { fetchImageBlob } from '../api/portfolio.js'
import { useResource } from '../api/useResource.js'

/**
 * A photograph that needs the owner's access token (any photograph, in the owner's own
 * screens). Public pages use a plain <img> instead.
 */
export default function ProtectedImage({ src, alt, className = '' }) {
  const { status, data } = useResource(`image-${src}`, () => fetchImageBlob(src).then((blob) => URL.createObjectURL(blob)))

  // Release the local copy when the picture goes away.
  useEffect(() => {
    return () => {
      if (data) URL.revokeObjectURL(data)
    }
  }, [data])

  if (status === 'ready') return <img src={data} alt={alt} className={className} />
  return (
    <div className={`sp-photo-placeholder ${className}`} role="img" aria-label={status === 'error' ? 'Photograph unavailable' : 'Loading photograph'}>
      <i className={`bi ${status === 'error' ? 'bi-image-alt' : 'bi-image'}`} aria-hidden="true"></i>
    </div>
  )
}
