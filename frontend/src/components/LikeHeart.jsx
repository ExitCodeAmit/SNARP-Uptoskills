import { useId, useState } from 'react'

const OUTLINE = 'M178,40c-20.65,0-38.73,8.88-50,23.89C116.73,48.88,98.65,40,78,40a62.07,62.07,0,0,0-62,62c0,70,103.79,126.66,108.21,129a8,8,0,0,0,7.58,0C136.21,228.66,240,172,240,102A62.07,62.07,0,0,0,178,40ZM128,214.8C109.74,204.16,32,155.69,32,102A46.06,46.06,0,0,1,78,56c19.45,0,35.78,10.36,42.6,27a8,8,0,0,0,14.8,0c6.82-16.67,23.15-27,42.6-27a46.06,46.06,0,0,1,46,46C224,155.61,146.24,204.15,128,214.8Z'
const SOLID = 'M240,102c0,70-103.79,126.66-108.21,129a8,8,0,0,1-7.58,0C119.79,228.66,16,172,16,102A62.07,62.07,0,0,1,78,40c20.65,0,38.73,8.88,50,23.89C139.27,48.88,157.35,40,178,40A62.07,62.07,0,0,1,240,102Z'
const WAVE = 'M0,0Q32,-14,64,0T128,0T192,0T256,0T320,0T384,0T448,0T512,0V260H0Z'

export default function LikeHeart({ liked, size = 16 }) {
  const clipId = `like-${useId().replace(/[^\w-]/g, '')}`
  const [wasLiked, setWasLiked] = useState(liked)
  const [fills, setFills] = useState(0)
  if (wasLiked !== liked) {
    setWasLiked(liked)
    if (liked) setFills((count) => count + 1)
  }

  return (
    <svg key={fills} className={`like-heart ${liked && fills ? 'is-filling' : ''}`} width={size} height={size} viewBox="0 0 256 256" fill="currentColor" aria-hidden="true" focusable="false">
      {liked && (
        <>
          <clipPath id={clipId}><path className="like-heart-wave" d={WAVE} /></clipPath>
          <path d={SOLID} clipPath={`url(#${clipId})`} />
        </>
      )}
      <path d={OUTLINE} />
    </svg>
  )
}
