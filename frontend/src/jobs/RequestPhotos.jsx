import ProtectedImage from '../portfolio/ProtectedImage.jsx'

/** Reference photographs. They need the viewer's token, so ProtectedImage fetches them. */
export default function RequestPhotos({ images }) {
  if (!images?.length) return null
  return (
    <ul className="sp-job-photos list-unstyled" aria-label="Reference photographs">
      {images.map((image, i) => (
        <li key={image.id}>
          <ProtectedImage src={image.url} alt={image.caption || `Reference photograph ${i + 1}`} className="sp-job-photo" />
          {image.caption && <p className="sp-job-caption">{image.caption}</p>}
        </li>
      ))}
    </ul>
  )
}
