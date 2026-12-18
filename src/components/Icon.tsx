type IconName =
  | 'compass'
  | 'search'
  | 'library'
  | 'queue'
  | 'user'
  | 'play'
  | 'pause'
  | 'next'
  | 'prev'
  | 'heart'
  | 'volume'
  | 'mute'
  | 'repeat'
  | 'repeatOne'
  | 'shuffle'
  | 'close'
  | 'chevronLeft'
  | 'expand'
  | 'refresh'
  | 'login'
  | 'music'
  | 'logout'
  | 'wallpaper'
  | 'settings'
  | 'edit'
  | 'arrowUp'
  | 'arrowDown'

type IconProps = {
  name: IconName
  size?: number
  filled?: boolean
  className?: string
}

export function Icon({ name, size = 18, filled = false, className }: IconProps) {
  const props = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: filled ? 'currentColor' : 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    className: ['icon', className].filter(Boolean).join(' '),
  }

  switch (name) {
    case 'compass':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="m14.8 9.2-1.6 3.9-3.9 1.7 1.6-4z" />
        </svg>
      )
    case 'search':
      return (
        <svg {...props}>
          <circle cx="10.8" cy="10.8" r="6.4" />
          <path d="m15.5 15.5 4.1 4.1" />
        </svg>
      )
    case 'library':
      return (
        <svg {...props}>
          <path d="M5 5.5h10.5a2 2 0 0 1 2 2v11H7a2 2 0 0 1-2-2z" />
          <path d="M8.5 9h5.5M8.5 12.5h5.5M8.5 16h3.5" />
        </svg>
      )
    case 'queue':
      return (
        <svg {...props}>
          <path d="M4 6.5h10M4 12h10M4 17.5h7" />
          <path d="M17 15.5v-7l4-1v8.2" />
          <circle cx="15.5" cy="17" r="1.7" />
          <circle cx="19.5" cy="16" r="1.5" />
        </svg>
      )
    case 'user':
      return (
        <svg {...props}>
          <circle cx="12" cy="8.5" r="3.5" />
          <path d="M5 20c.6-3.4 3.1-5.2 7-5.2s6.4 1.8 7 5.2" />
        </svg>
      )
    case 'play':
      return (
        <svg {...props} fill="currentColor" stroke="none">
          <path d="M8.1 5.4a.8.8 0 0 1 1.2-.7l9.1 6.6a.85.85 0 0 1 0 1.4l-9.1 6.6a.8.8 0 0 1-1.2-.7z" />
        </svg>
      )
    case 'pause':
      return (
        <svg {...props} fill="currentColor" stroke="none">
          <rect x="6.5" y="5" width="3.8" height="14" rx="1" />
          <rect x="13.7" y="5" width="3.8" height="14" rx="1" />
        </svg>
      )
    case 'next':
      return (
        <svg {...props} fill="currentColor" stroke="none">
          <path d="M6 6.2a.7.7 0 0 1 1.1-.6l8 5.8a.72.72 0 0 1 0 1.2l-8 5.8a.7.7 0 0 1-1.1-.6z" />
          <rect x="16.8" y="6" width="2.2" height="12" rx=".8" />
        </svg>
      )
    case 'prev':
      return (
        <svg {...props} fill="currentColor" stroke="none">
          <path d="M18 6.2a.7.7 0 0 0-1.1-.6l-8 5.8a.72.72 0 0 0 0 1.2l8 5.8a.7.7 0 0 0 1.1-.6z" />
          <rect x="5" y="6" width="2.2" height="12" rx=".8" />
        </svg>
      )
    case 'heart':
      return (
        <svg {...props}>
          <path d="M20.7 8.7c0 4.5-8.7 10-8.7 10s-8.7-5.5-8.7-10A4.4 4.4 0 0 1 12 6.2a4.4 4.4 0 0 1 8.7 2.5Z" />
        </svg>
      )
    case 'volume':
      return (
        <svg {...props}>
          <path d="M5 9.5h3.5L13 6v12l-4.5-3.5H5z" />
          <path d="M16 9c1 .8 1.5 1.8 1.5 3S17 14.2 16 15M18.3 6.7c1.6 1.3 2.4 3 2.4 5.3s-.8 4-2.4 5.3" />
        </svg>
      )
    case 'mute':
      return (
        <svg {...props}>
          <path d="M5 9.5h3.5L13 6v12l-4.5-3.5H5zM16.5 9.5l4 5M20.5 9.5l-4 5" />
        </svg>
      )
    case 'repeat':
      return (
        <svg {...props}>
          <path d="M5 8.5 7.5 6H17a3 3 0 0 1 3 3v1M19 15.5 16.5 18H7a3 3 0 0 1-3-3v-1" />
          <path d="m5 6 2.5 2.5M19 18l-2.5-2.5" />
        </svg>
      )
    case 'repeatOne':
      return (
        <svg {...props}>
          <path d="M5 8.5 7.5 6H17a3 3 0 0 1 3 3v1M19 15.5 16.5 18H7a3 3 0 0 1-3-3v-1" />
          <path d="m5 6 2.5 2.5M19 18l-2.5-2.5M11.4 10.5l1.7-1v5.2" />
        </svg>
      )
    case 'shuffle':
      return (
        <svg {...props}>
          <path d="M4 7h3.2c4.8 0 4.9 10 9.6 10H20M17 14l3 3-3 3M4 17h3.2c1.7 0 2.8-1.2 3.9-2.7M14.5 9.7c.8-1 1.7-1.7 3-1.7H20M17 5l3 3-3 3" />
        </svg>
      )
    case 'close':
      return (
        <svg {...props}>
          <path d="m6 6 12 12M18 6 6 18" />
        </svg>
      )
    case 'chevronLeft':
      return (
        <svg {...props}>
          <path d="m14.5 5-7 7 7 7" />
        </svg>
      )
    case 'expand':
      return (
        <svg {...props}>
          <path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5" />
        </svg>
      )
    case 'refresh':
      return (
        <svg {...props}>
          <path d="M19 7v4h-4M5 17v-4h4" />
          <path d="M6.7 8.2A7 7 0 0 1 19 11M17.3 15.8A7 7 0 0 1 5 13" />
        </svg>
      )
    case 'login':
      return (
        <svg {...props}>
          <path d="M10 5H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h4M14 8l4 4-4 4M9 12h9" />
        </svg>
      )
    case 'music':
      return (
        <svg {...props}>
          <path d="M9 18V6l10-2v12" />
          <circle cx="6.5" cy="18" r="2.5" />
          <circle cx="16.5" cy="16" r="2.5" />
        </svg>
      )
    case 'logout':
      return (
        <svg {...props}>
          <path d="M14 5h4a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-4M10 8l-4 4 4 4M6 12h9" />
        </svg>
      )
    case 'wallpaper':
      return (
        <svg {...props}>
          <rect x="3.5" y="5" width="17" height="14" rx="2" />
          <circle cx="9" cy="10" r="1.5" />
          <path d="m5.5 17 4.2-4.5 3.1 3 2.2-2.2 3.5 3.7" />
        </svg>
      )
    case 'settings':
      return (
        <svg {...props}>
          <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
          <circle cx="16" cy="7" r="2" />
          <circle cx="8" cy="17" r="2" />
        </svg>
      )
    case 'edit':
      return (
        <svg {...props}>
          <path d="M4 20h4l10.5-10.5-4-4L4 16z" />
          <path d="m13.5 6.5 4 4M12 20h8" />
        </svg>
      )
    case 'arrowUp':
      return (
        <svg {...props}>
          <path d="M12 19V5M6.5 10.5 12 5l5.5 5.5" />
        </svg>
      )
    case 'arrowDown':
      return (
        <svg {...props}>
          <path d="M12 5v14M6.5 13.5 12 19l5.5-5.5" />
        </svg>
      )
  }
}
