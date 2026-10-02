import { useState, useEffect } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { FaGithub, FaLinkedin, FaEnvelope } from 'react-icons/fa'
import { FaXTwitter } from 'react-icons/fa6'
import { SiReaddotcv } from 'react-icons/si'
import Animation from './AnimationSwitch'
import avatar from '../public/avatar.jpg'

export default function SiteHeader({ alwaysCollapsed = false, staticFlower = false }) {
  const [scrollProgress, setScrollProgress] = useState(alwaysCollapsed ? 1 : 0)
  const [headerOffset, setHeaderOffset] = useState(0)
  const [windowWidth, setWindowWidth] = useState(1200)
  const [flowerSeed, setFlowerSeed] = useState(null)
  const [isPositioned, setIsPositioned] = useState(false)
  const [isVisible, setIsVisible] = useState(false)

  useEffect(() => {
    const handleScroll = () => {
      if (alwaysCollapsed) return
      const progress = Math.min(1, window.scrollY / 250)
      setScrollProgress(progress)
      // Once collapsed, slide header out as content approaches
      const collapsedHeaderHeight = 72
      const contentStart = 450
      const hideStart = contentStart - collapsedHeaderHeight
      if (window.scrollY > hideStart) {
        setHeaderOffset(-(window.scrollY - hideStart))
      } else {
        setHeaderOffset(0)
      }
    }

    const handleResize = () => {
      setWindowWidth(window.innerWidth)
    }

    // Read seed from URL param
    const params = new URLSearchParams(window.location.search)
    const seedParam = params.get('seed')
    if (seedParam) {
      const parsed = parseInt(seedParam, 10)
      if (!isNaN(parsed)) {
        setFlowerSeed(parsed)
      }
    }

    handleResize()
    if (alwaysCollapsed) {
      setScrollProgress(1)
    }

    requestAnimationFrame(() => {
      setIsPositioned(true)
      requestAnimationFrame(() => {
        setIsVisible(true)
      })
    })

    window.addEventListener('scroll', handleScroll, { passive: true })
    window.addEventListener('resize', handleResize, { passive: true })
    return () => {
      window.removeEventListener('scroll', handleScroll)
      window.removeEventListener('resize', handleResize)
    }
  }, [alwaysCollapsed])

  const collapsed = scrollProgress > 0.5

  // Footprint reserved for the bloom: 110px -> 48px. Not a photo any more -- the
  // avatar is smaller and sits below the links now -- but still the box everything
  // else lays itself out against.
  const bloomSize = 110 - scrollProgress * 62

  // Avatar: 72px -> 34px. Kept well under the bloom's footprint on purpose; it is
  // a signature under the drawing, not the subject of the header.
  const avatarSize = 72 - scrollProgress * 38

  // Drop from the hero bloom's centre to the top of the links. Measured off the
  // corolla, not off the bloom's layout box: the head is the largest thing in the
  // drawing and the old 110px well put the icon row inside it. Set to clear the
  // typical head rather than the largest one -- the rare seed whose petals reach
  // this far puts a pale rim behind a solid glyph, which reads fine, and buying
  // the last 30px would push the avatar off a short viewport for every seed.
  const linksGap = 178

  // Icon size: 1.5rem (24px) -> 1rem (16px)
  const iconSize = 1.5 - scrollProgress * 0.5

  // Mojo size: 32px -> 20px
  const mojoSize = 32 - scrollProgress * 12

  // Animation scale. The hero is three plants now, not one bloom: the group
  // reaches roughly 320px either side of the middle flower's centre, so the
  // viewport it has to fit into is wider than a single 220px head needed and a
  // narrow screen gives back correspondingly more. The collapsed end is unchanged
  // -- the companions fold away into the mark, which still has only 44px to the
  // canvas edge and 36px to the top of a 72px header.
  const isLargeScreen = windowWidth > 768
  const heroScale = Math.min(1, windowWidth / 560)
  const collapsedScale = isLargeScreen ? 0.26 : 0.21
  const animationScale = heroScale + scrollProgress * (collapsedScale - heroScale)

  // Bloom center position
  const initialBloomX = windowWidth / 2
  const collapsedBloomX = 20 + bloomSize / 2
  const bloomCenterX = initialBloomX + scrollProgress * (collapsedBloomX - initialBloomX)

  const initialBloomY = 190 + 55
  const collapsedBloomY = 12 + bloomSize / 2
  const bloomCenterY = initialBloomY + scrollProgress * (collapsedBloomY - initialBloomY)

  return (
    <>
      {/* Animation - full width canvas */}
      <div
        style={{
          position: 'fixed',
          top: headerOffset,
          left: 0,
          width: '100%',
          zIndex: -1,
          pointerEvents: 'none',
        }}
      >
        <Animation
          centerX={bloomCenterX}
          centerY={bloomCenterY}
          scale={animationScale}
          seed={flowerSeed}
          isStatic={staticFlower}
        />
      </div>

      {/* Header */}
      <header
        style={{
          position: 'fixed',
          top: headerOffset,
          left: 0,
          right: 0,
          zIndex: 10,
        }}
      >
        {/* Social icons, with the avatar underneath them. Expanded, this is a
            column centred under the bloom: links first, then the photo. Collapsed,
            the same two children lay out as one row beside the header mark -- a
            72px bar has no room for a second line, and the flex direction is the
            only thing that has to change to get there. */}
        <div
          style={{
            position: 'absolute',
            left: collapsed ? bloomCenterX + bloomSize / 2 + 16 : bloomCenterX,
            top: collapsed ? bloomCenterY : bloomCenterY + linksGap,
            transform: collapsed ? 'translateY(-50%)' : 'translateX(-50%)',
            display: 'flex',
            flexDirection: collapsed ? 'row' : 'column',
            alignItems: 'center',
            gap: collapsed ? '0.75rem' : '1.25rem',
            opacity: isVisible ? 1 : 0,
            transition: isPositioned
              ? `opacity 2s ease-out, left 0.3s ease-out, top 0.3s ease-out, transform 0.3s ease-out, gap 0.3s ease-out`
              : 'none',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: collapsed ? '0.75rem' : '1.5rem',
              transition: 'gap 0.3s ease',
            }}
          >
            <a
              href="https://github.com/erulabs"
              rel="noreferrer nofollow"
              target="_blank"
              title="Checkout some of my code"
              style={{
                fontSize: `${iconSize}rem`,
                display: 'flex',
                alignItems: 'center',
                height: mojoSize,
                transition: 'font-size 0.3s ease',
              }}
            >
              <FaGithub />
            </a>
            <a
              href="https://twitter.com/erulabs"
              rel="noreferrer nofollow"
              target="_blank"
              title="I do the bird-app"
              style={{
                fontSize: `${iconSize}rem`,
                display: 'flex',
                alignItems: 'center',
                height: mojoSize,
                transition: 'font-size 0.3s ease',
              }}
            >
              <FaXTwitter />
            </a>
            <a
              href="mailto:seandon.mooy@gmail.com"
              rel="noreferrer nofollow"
              target="_blank"
              title="Send an email to Seandon"
              style={{
                fontSize: `${iconSize}rem`,
                display: 'flex',
                alignItems: 'center',
                height: mojoSize,
                transition: 'font-size 0.3s ease',
              }}
            >
              <FaEnvelope />
            </a>
            <a
              href="/resume"
              rel="noreferrer nofollow"
              target="_blank"
              title="View my resume"
              style={{
                fontSize: `${iconSize}rem`,
                display: 'flex',
                alignItems: 'center',
                height: mojoSize,
                transition: 'font-size 0.3s ease',
              }}
            >
              <SiReaddotcv />
            </a>
            <a
              href="https://www.linkedin.com/in/seandonmooy/"
              rel="noreferrer nofollow"
              target="_blank"
              title="super srs now"
              style={{
                fontSize: `${iconSize}rem`,
                display: 'flex',
                alignItems: 'center',
                height: mojoSize,
                transition: 'font-size 0.3s ease',
              }}
            >
              <FaLinkedin />
            </a>
            <a
              href="https://classdojo.com"
              rel="noreferrer nofollow"
              target="_blank"
              title="I am an Engineering Leader at ClassDojo, an amazing education company"
              style={{
                display: 'flex',
                alignItems: 'center',
                transition: 'all 0.3s ease',
                marginTop: -6,
              }}
            >
              <Image
                src="/mojo-shuffle.gif"
                alt="ClassDojo Mojo"
                width={mojoSize}
                height={mojoSize}
                unoptimized
                style={{ transition: 'all 0.3s ease' }}
              />
            </a>
          </div>

          <div
            onClick={e => {
              e.preventDefault()
              if (alwaysCollapsed) {
                window.location.href = '/'
              } else {
                setFlowerSeed(Math.floor(Math.random() * 1_000_000))
              }
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              cursor: 'pointer',
              transition: 'all 0.3s ease',
            }}
          >
            <Image
              src={avatar}
              title={alwaysCollapsed ? 'Back to the front page' : 'Well, hello! (click to grow new flowers)'}
              alt="A picture of the author, Seandon!"
              height={avatarSize}
              width={avatarSize}
              style={{
                borderRadius: '100px',
                transition: isPositioned ? 'all 0.3s ease' : 'none',
              }}
            />
          </div>
        </div>
      </header>
    </>
  )
}
