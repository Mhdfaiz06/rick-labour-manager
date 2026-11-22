import { Outlet } from 'react-router-dom'

/** Route wrapper for /developer/* (each screen draws its own DevPage with the banner). */
export default function DevLayout() {
  return <Outlet />
}
