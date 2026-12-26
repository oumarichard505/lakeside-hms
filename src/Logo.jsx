import React, {useId} from 'react'
import './logo.css'

// The mark: a medical cross with a lake across its lower half.
// index.html (opening screen) and public/favicon.svg carry the same three shapes.
const cross = 'M21 4h6a5 5 0 0 1 5 5v7h7a5 5 0 0 1 5 5v6a5 5 0 0 1-5 5h-7v7a5 5 0 0 1-5 5h-6a5 5 0 0 1-5-5v-7H9a5 5 0 0 1-5-5v-6a5 5 0 0 1 5-5h7V9a5 5 0 0 1 5-5Z'
const sky = 'M0 0H48V21.5C40 27 33 27 24 23.5S8 19.5 0 24.5Z'
const lake = 'M0 27.3C8 22.3 15 22.8 24 26.3S40 29.8 48 24.3V35.4C40 38 33 37.4 24 35.5S8 33 0 35Z'
const deep = 'M0 37.6C8 35.6 15 36.2 24 38.1S40 40.6 48 38V48H0Z'

// onDark: white cross for the sidebar; otherwise deep teal for white backgrounds.
export function LogoMark({onDark}) {
  const id = useId().replace(/:/g,'')
  const [a,b] = onDark ? ['#ffffff','#d3f3ee'] : ['#0a4f52','#0f7f79']
  const [c,d] = onDark ? ['#7fe9da','#2fb9ac'] : ['#17a497','#4fd0c0']
  return <svg className="logo-mark" viewBox="0 0 48 48" aria-hidden="true">
    <defs>
      <clipPath id={id+'c'}><path d={cross}/></clipPath>
      <linearGradient id={id+'s'} x1="0" y1="0" x2="1" y2="1"><stop stopColor={a}/><stop offset="1" stopColor={b}/></linearGradient>
      <linearGradient id={id+'l'} x1="0" y1="0" x2="1" y2="0"><stop stopColor={c}/><stop offset="1" stopColor={d}/></linearGradient>
    </defs>
    <g clipPath={`url(#${id}c)`}><path d={sky} fill={`url(#${id}s)`}/><path d={lake} fill={`url(#${id}l)`}/><path d={deep} fill={`url(#${id}l)`} opacity=".72"/></g>
  </svg>
}

export const Logo = ({onDark}) => <><LogoMark onDark={onDark}/><span className="brand-copy">Lakeside<small>HEALTHCARE</small></span></>
