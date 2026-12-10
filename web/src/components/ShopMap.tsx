import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { ShopResult } from '../services/shopService'

/** Map of results that have real coordinates. Tiles come from OpenStreetMap. */
export default function ShopMap({ origin, shops }: { origin: { lat: number; lon: number } | null; shops: ShopResult[] }) {
  const el = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!el.current) return
    const map = L.map(el.current, { scrollWheelZoom: false })
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map)
    const pts: L.LatLngExpression[] = []
    if (origin) {
      L.circleMarker([origin.lat, origin.lon], { radius: 8, color: '#13203a', fillColor: '#ff6a3d', fillOpacity: 1, weight: 3 })
        .addTo(map).bindPopup('Search centre')
      pts.push([origin.lat, origin.lon])
    }
    for (const s of shops) {
      if (s.lat === null || s.lon === null) continue
      const color = s.tier === 'lists_brand' ? '#11806a' : s.tier === 'lists_category' ? '#2f6fd1' : '#5f6a80'
      const popup = document.createElement('div')
      const strong = document.createElement('strong')
      strong.textContent = s.name
      popup.append(strong, document.createElement('br'), document.createTextNode(s.distanceKm !== null ? `${s.distanceKm} km away` : ''))
      L.circleMarker([s.lat, s.lon], { radius: 7, color: '#fff', weight: 2, fillColor: color, fillOpacity: 1 }).addTo(map).bindPopup(popup)
      pts.push([s.lat, s.lon])
    }
    if (pts.length) map.fitBounds(L.latLngBounds(pts).pad(0.15))
    else map.setView([20, 0], 2)
    return () => { map.remove() }
  }, [origin, shops])
  return <div ref={el} className="map" role="region" aria-label="Map of repair businesses" />
}
