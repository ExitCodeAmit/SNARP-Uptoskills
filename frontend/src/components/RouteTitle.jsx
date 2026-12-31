import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { formatTitle, routeTitle } from '../pageTitle'

export default function RouteTitle() {
  const { pathname } = useLocation()
  useEffect(() => {
    document.title = formatTitle(routeTitle(pathname))
  }, [pathname])
  return null
}
