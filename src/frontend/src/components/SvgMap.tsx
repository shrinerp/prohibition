import React, { useMemo } from 'react'
import { geoAlbersUsa, geoPath } from 'd3-geo'
import { feature, mesh, merge } from 'topojson-client'
import type { Topology, GeometryCollection } from 'topojson-specification'
import usAtlasRaw from 'us-atlas/states-10m.json'

const usAtlas = usAtlasRaw as unknown as Topology<{
  states: GeometryCollection
  nation: GeometryCollection
}>

export interface CityNode {
  id: number
  name: string
  lat: number
  lon: number
  ownerColor?: string
  isCoastal?: boolean
  populationTier?: 'small' | 'medium' | 'large' | 'major'
}

const TIER_RADIUS: Record<string, number> = { small: 6, medium: 8, large: 10, major: 13 }

export interface Road {
  fromCityId: number
  toCityId: number
}

export interface PlayerToken {
  playerId: number
  cityId: number
  color: string
  isMe: boolean
}

interface SvgMapProps {
  cities: CityNode[]
  roads: Road[]
  transparent?: boolean
  playerTokens: PlayerToken[]
  currentCityId?: number | null
  homeCityId?: number | null
  selectedCityId?: number | null
  reachableCityIds?: Set<number> | null
  pathCityIds?: Set<number> | null
  cityStockpiles?: Map<number, number>
  simplified?: boolean
  highlightCoastal?: boolean
  onCityClick?: (cityId: number) => void
}

export const SVG_W = 800
export const SVG_H = 480
const PAD  = 20

// Pre-compute once at module load — continental US only (exclude Alaska=2, Hawaii=15)
const EXCLUDE_FIPS = new Set([2, 15])
const continentalGeometries = {
  ...usAtlas.objects.states,
  geometries: usAtlas.objects.states.geometries.filter(g => !EXCLUDE_FIPS.has(Number(g.id)))
}
const statesGeo = feature(usAtlas, continentalGeometries)
const nationGeo = merge(usAtlas, continentalGeometries.geometries as any)
const stateMesh = mesh(usAtlas, continentalGeometries, (a, b) => a !== b)

const projection = geoAlbersUsa().fitExtent(
  [[PAD, PAD], [SVG_W - PAD, SVG_H - PAD]],
  statesGeo
)
const pathGen = geoPath().projection(projection)

const NATION_D = pathGen(nationGeo) ?? ''
const STATES_D = pathGen(stateMesh) ?? ''
const STATE_PATHS = statesGeo.features.map(f => pathGen(f) ?? '')

// Mountain SVG paths — worldofprintables.com outline mountains, viewBox 0 130 760 400
const MT_D1 = "M390.62,135.1c15.61,23.21,30.57,45.44,45.65,67.87,6.28-4.51,12.42-8.93,18.98-13.65,8.79,8.61,17.53,17.17,26.26,25.74,9.6,9.42,19.22,18.84,28.77,28.31,1.36,1.35,2.7,2.86,3.55,4.55,16.59,33.14,33.11,66.31,49.64,99.49,.39,.79,.61,1.66-.02,3.13-35.87-37.99-71.74-75.98-108.74-115.17,10.14,25.46,19.71,49.47,29.28,73.49-.3,.19-.59,.37-.89,.56-23.21-21.02-46.43-42.05-70.26-63.63-.22,2.07-.49,3.47-.5,4.87-.03,16.38,.13,32.77-.19,49.15-.05,2.67-1.45,6.08-3.41,7.82-36.23,32.3-72.64,64.39-109.95,95.9,18.43-34.51,36.87-69.02,55.99-104.82-32.27,21.53-62.54,42.83-89.89,68.31-43.51,40.53-88.01,79.99-132.05,119.95-6.62,6.01-12.99,12.31-20.71,19.66,3.82-12.75,7.19-24.02,10.87-36.31-22.13,9.97-43.38,19.56-64.64,29.14l-.55-.94c7.35-6.56,14.68-13.12,22.04-19.66,41.83-37.16,83.66-74.31,125.49-111.46,19.53-17.34,39.2-34.52,58.5-52.11,5.56-5.06,10.7-10.84,14.95-17.03,35.47-51.64,70.69-103.45,106-155.2,1.62-2.38,3.39-4.65,5.81-7.95Z"
const MT_D2 = "M654.61,387.95c34.82,36.48,69.52,72.84,104.22,109.19-.34,.49-.68,.98-1.02,1.46-40.44-25.89-80.89-51.78-121.33-77.67-.4,.22-.8,.44-1.2,.66l39.88,73.35-.81,.76c-38.75-28.92-77.5-57.84-116.25-86.76l-1.18,.82c8.88,17.46,17.75,34.91,26.63,52.37-.35,.31-.7,.63-1.05,.94-26.61-18.77-53.21-37.54-80.96-57.11,2.88,17.9,5.57,34.65,8.54,53.07-8.09-6.34-14.98-11.73-21.89-17.15-23.7,18.12-47.1,36.01-70.5,53.9-.39-.32-.78-.63-1.17-.95,17.98-36.93,35.96-73.86,54.03-110.98-1.9-1.5-3.77-2.62-5.17-4.17-2.57-2.85-4.53-2.23-7.38-.09-33,24.81-66.1,49.49-99.2,74.16-13.95,10.39-27.98,20.68-42.69,30.26l57.86-71.5-.54-.75c-56.91,29.41-113.81,58.81-170.72,88.22-.3-.53-.6-1.06-.91-1.59,9.85-7.02,19.65-14.1,29.56-21.03,64.26-44.94,128.56-89.82,192.75-134.84,3.85-2.7,6.75-3.03,10.99-.76,10.1,5.41,20.66,9.97,30.81,15.3,4.03,2.12,7.07,1.65,10.68-.71,7.32-4.78,14.88-9.18,22.87-14.06,16.41,17.81,32.72,35.52,48.96,53.14,1.1-.29,2.07-.26,2.56-.73,7.26-6.86,13.71-5.69,21.49,.18,10.37,7.82,21.95,14.02,32.8,21.24,3.12,2.08,5.23,1.96,8.18-.09,13.56-9.41,27.26-18.61,41.18-28.07Z"

// Cascades and Rockies — pre-projected at module load
const MOUNTAIN_POSITIONS = [
  // Cascades (Oregon + Washington)
  [43.7, -122.1], [44.1, -121.8], [45.4, -121.7], [46.9, -121.7], [48.5, -121.0],
  // Rockies (Colorado → Montana)
  [37.3, -106.0], [38.8, -106.5], [41.0, -106.2], [43.1, -109.5], [45.0, -110.0], [48.2, -113.5],
].map(([lat, lon]) => projectLatLon(lat, lon))
 .filter((p): p is { x: number; y: number } => p !== null)

export function projectLatLon(lat: number, lon: number): { x: number; y: number } | null {
  const coords = projection([lon, lat])
  return coords ? { x: coords[0], y: coords[1] } : null
}

export default function SvgMap({ cities, roads, playerTokens, currentCityId, homeCityId, selectedCityId, reachableCityIds, pathCityIds, cityStockpiles, onCityClick, transparent, simplified, highlightCoastal }: SvgMapProps) {
  const positions = useMemo(() => {
    const map = new Map<number, { x: number; y: number }>()
    for (const city of cities) {
      const pos = projectLatLon(city.lat, city.lon)
      if (pos) map.set(city.id, pos)
    }
    return map
  }, [cities])

  return (
    <svg
      viewBox={`0 0 ${SVG_W} ${SVG_H}`}
      className="w-full h-full"
      style={{ background: (transparent || simplified) ? 'transparent' : '#1a1006' }}
    >
      <defs>
        <filter id="map-sepia">
          <feColorMatrix type="matrix" values="
            0.50 0.35 0.15 0 0.04
            0.38 0.48 0.14 0 0.02
            0.18 0.22 0.60 0 0
            0    0    0    1 0
          "/>
        </filter>
        {/* Mountain icon — two-path outline symbol, viewBox crops to content */}
        <symbol id="mt-icon" viewBox="0 130 760 400" preserveAspectRatio="xMidYMid meet">
          <path d={MT_D1} fill="none" stroke="currentColor" strokeWidth="28" strokeLinejoin="round" strokeLinecap="round" />
          <path d={MT_D2} fill="none" stroke="currentColor" strokeWidth="28" strokeLinejoin="round" strokeLinecap="round" />
        </symbol>
        {/* Subtle hand-drawn wobble — applied to borders and roads */}
        <filter id="map-wobble" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.022" numOctaves="2" seed="42" result="noise"/>
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="3" xChannelSelector="R" yChannelSelector="G"/>
        </filter>
      </defs>

      {/* Ocean background */}
      {!transparent && !simplified && <rect width={SVG_W} height={SVG_H} fill="#1a1006" style={{ pointerEvents: 'none' }} />}

      {/* Ocean ripple lines — rendered before state fills so land covers inland crossings.
           translate(48.0179, 23.2449) = inverse of the matrix Illustrator applied when importing the game SVG,
           which aligns these ripple coordinates back to the game's AlbersUSA projection space. */}
      {!transparent && !simplified && (
        <g transform="translate(48.0179, 23.2449)" opacity={0.25} style={{ pointerEvents: 'none' }}>
        {/* East coast ripples */}
          <path d="M690.6,25.5L695.7,40.5L698.6,46.5L699.7,52.5L699.0,58.5L697.1,64.5L693.6,70.5L689.3,76.5L685.0,82.5L680.6,88.5L675.8,94.5L674.3,100.5L675.8,106.5L679.5,112.5L680.6,118.5L679.1,124.5L674.2,130.5L665.2,136.5L656.4,142.5L650.9,148.5L647.9,154.5L645.2,160.5L642.2,166.5L639.5,172.5L637.1,178.5L635.9,184.5L635.8,190.5L635.9,196.5L635.0,202.5L633.1,208.5L631.9,214.5L633.0,220.5L635.9,226.5L638.7,232.5L639.5,238.5L636.8,244.5L631.3,250.5L625.6,256.5L619.6,262.5L614.7,268.5L609.7,274.5L604.4,280.5L598.0,286.5L591.8,292.5L588.0,298.5L585.3,304.5L582.7,310.5L579.8,316.5L576.9,322.5L574.9,328.5L572.0,334.5L574.3,340.5L575.4,346.5L579.2,352.5L581.5,358.5L583.1,364.5L589.1,370.5L593.3,376.5L600.2,382.5L603.5,388.5L605.2,394.5L605.2,400.5L604.9,406.5L604.7,412.5L604.2,418.5L603.0,424.5L601.6,430.5L598.0,436.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.85,strokeWidth:'1.4px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M696.2,25.5L702.6,40.5L704.9,46.5L705.5,52.5L704.8,58.5L702.8,64.5L699.2,70.5L694.7,76.5L690.7,82.5L687.1,88.5L683.0,94.5L681.5,100.5L681.8,106.5L684.0,112.5L684.6,118.5L684.1,124.5L681.3,130.5L673.7,136.5L664.5,142.5L656.7,148.5L651.3,154.5L648.2,160.5L647.2,166.5L647.4,172.5L646.5,178.5L644.2,184.5L641.0,190.5L638.7,196.5L637.9,202.5L638.6,208.5L640.3,214.5L642.4,220.5L643.7,226.5L643.6,232.5L642.4,238.5L640.3,244.5L637.2,250.5L633.8,256.5L628.2,262.5L621.8,268.5L614.5,274.5L608.3,280.5L602.5,286.5L598.0,292.5L595.4,298.5L592.6,304.5L589.2,310.5L585.4,316.5L582.1,322.5L580.4,328.5L577.8,334.5L580.3,340.5L581.4,346.5L585.5,352.5L588.2,358.5L589.9,364.5L595.2,370.5L598.3,376.5L604.6,382.5L608.5,388.5L611.9,394.5L613.3,400.5L612.9,406.5L610.9,412.5L608.2,418.5L606.2,424.5L606.3,430.5L605.4,436.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.8,strokeWidth:'1.3px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M704.2,25.5L710.3,40.5L711.8,46.5L711.9,52.5L711.2,58.5L709.4,64.5L706.0,70.5L701.6,76.5L697.6,82.5L694.3,88.5L690.6,94.5L689.4,100.5L689.5,106.5L690.9,112.5L690.4,118.5L689.5,124.5L687.1,130.5L680.9,136.5L673.2,142.5L666.1,148.5L660.0,154.5L654.9,160.5L651.9,166.5L651.4,172.5L651.6,178.5L651.7,184.5L650.8,190.5L649.2,196.5L646.8,202.5L644.7,208.5L644.0,214.5L645.7,220.5L648.8,226.5L651.7,232.5L653.0,238.5L651.2,244.5L646.0,250.5L639.3,256.5L631.5,262.5L625.0,268.5L620.0,274.5L616.9,280.5L613.2,286.5L608.5,292.5L603.6,298.5L597.9,304.5L592.6,310.5L589.2,316.5L588.2,322.5L589.2,328.5L588.0,334.5L589.9,340.5L589.0,346.5L590.9,352.5L592.5,358.5L594.9,364.5L601.9,370.5L606.6,376.5L613.6,382.5L617.0,388.5L619.1,394.5L619.4,400.5L618.6,406.5L617.0,412.5L615.0,418.5L613.5,424.5L613.7,430.5L612.7,436.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.75,strokeWidth:'1.2px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M713.8,40.5L716.9,46.5L720.1,52.5L722.4,58.5L722.1,64.5L717.9,70.5L710.8,76.5L703.5,82.5L698.0,88.5L694.2,94.5L695.0,100.5L698.3,106.5L702.4,112.5L702.9,118.5L700.8,124.5L695.6,130.5L686.5,136.5L677.1,142.5L670.3,148.5L666.2,154.5L664.0,160.5L663.2,166.5L663.1,172.5L662.1,178.5L659.8,184.5L656.7,190.5L653.9,196.5L652.1,202.5L651.7,208.5L653.0,214.5L656.0,220.5L657.7,223.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.7,strokeWidth:'1.1px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M652.1,250.5L645.9,256.5L639.0,262.5L633.5,268.5L629.0,274.5L625.9,280.5L621.8,286.5L616.6,292.5L611.4,298.5L605.6,304.5L600.4,310.5L596.9,316.5L595.8,322.5L596.6,328.5L595.5,334.5L597.9,340.5L597.8,346.5L600.2,352.5L601.9,358.5L603.5,364.5L609.3,370.5L612.9,376.5L619.5,382.5L623.4,388.5L627.0,394.5L629.1,400.5L629.4,406.5L627.6,412.5L624.0,418.5L621.3,421.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.7,strokeWidth:'1.1px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M729.1,49.5L731.9,55.5L732.1,61.5L728.9,67.5L722.3,73.5L714.9,79.5L708.6,85.5L704.7,91.5L703.2,97.5L705.7,103.5L709.8,109.5L712.0,115.5L711.5,121.5L708.5,127.5L700.8,133.5L691.2,139.5L681.8,145.5L676.6,151.5L673.1,157.5L671.2,163.5L671.1,169.5L671.4,175.5L670.7,181.5L668.8,187.5L666.4,193.5L663.7,199.5L661.4,205.5L660.3,211.5L661.1,217.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.62,strokeWidth:'1.0px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M658.2,256.5L649.8,262.5L642.0,268.5L635.3,274.5L630.9,280.5L627.1,286.5L623.7,292.5L621.2,298.5L617.9,304.5L613.9,310.5L609.9,316.5L606.7,322.5L604.5,328.5L600.8,334.5L602.0,340.5L602.6,346.5L607.4,352.5L612.2,358.5L616.6,364.5L623.5,370.5L626.1,376.5L630.1,382.5L630.8,388.5L631.7,394.5L632.8,400.5L634.2,406.5L635.2,412.5L634.9,418.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.62,strokeWidth:'1.0px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M735.6,52.5L737.4,58.5L738.0,64.5L735.9,70.5L731.6,76.5L726.7,82.5L722.1,88.5L717.5,94.5L715.9,100.5L716.0,106.5L717.3,112.5L716.4,118.5L714.8,124.5L711.9,130.5L706.0,136.5L699.6,142.5L694.5,148.5L690.3,154.5L686.2,160.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.55,strokeWidth:'0.9px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M672.0,196.5L672.4,202.5L673.5,208.5L675.2,214.5L677.5,220.5L679.4,226.5L679.9,232.5L678.8,238.5L675.4,244.5L670.0,250.5L664.1,256.5L657.5,262.5L652.0,268.5L647.5,274.5L644.4,280.5L640.8,286.5L636.4,292.5L632.2,298.5L627.0,304.5L621.6,310.5L617.1,316.5L614.2,322.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.55,strokeWidth:'0.9px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M616.7,349.5L621.4,355.5L625.4,361.5L632.0,367.5L634.6,373.5L639.0,379.5L639.7,385.5L640.7,391.5L641.9,397.5L643.3,403.5L644.5,409.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.55,strokeWidth:'0.9px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M748.9,61.5L748.1,67.5L744.2,73.5L738.8,79.5L733.2,85.5L728.5,91.5L724.8,97.5L724.2,103.5L725.2,109.5L725.3,115.5L724.3,121.5L722.5,127.5L717.4,133.5L711.1,139.5L704.7,145.5L701.2,151.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.5,strokeWidth:'0.85px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M680.8,214.5L683.8,220.5L687.1,226.5L689.6,232.5L690.4,238.5L688.4,244.5L683.5,250.5L677.0,256.5L668.7,262.5L660.8,268.5L653.9,274.5L648.9,280.5L644.4,286.5L640.5,292.5L638.0,298.5L635.4,304.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.5,strokeWidth:'0.85px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M623.7,352.5L626.3,358.5L629.8,364.5L637.4,370.5L642.3,376.5L649.4,382.5L653.2,388.5L656.3,394.5L658.1,400.5L658.4,406.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.5,strokeWidth:'0.85px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M754.0,73.5L748.2,79.5L742.4,85.5L737.5,91.5L733.7,97.5L733.1,103.5L734.0,109.5L734.0,115.5L732.8,121.5L730.6,127.5L725.3,133.5L718.8,139.5L715.5,142.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.45,strokeWidth:'0.8px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M696.3,235.5L697.6,241.5L695.6,247.5L691.6,253.5L685.8,259.5L678.5,265.5L671.2,271.5L664.2,277.5L657.8,283.5L651.0,289.5L645.7,295.5L643.4,298.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.45,strokeWidth:'0.8px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M643.3,364.5L648.4,370.5L650.2,376.5L654.4,382.5L656.0,388.5L658.2,394.5L660.4,400.5L661.5,403.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.45,strokeWidth:'0.8px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          {/* West coast ripples */}
          <path d="M35.2,4.5L34.9,10.5L33.4,16.5L31.8,22.5L31.5,28.5L31.8,34.5L31.9,40.5L30.7,46.5L27.7,52.5L24.0,58.5L20.8,64.5L18.6,70.5L17.4,79.5L14.6,85.5L11.0,91.5L7.7,97.5L6.4,103.5L6.5,109.5L6.3,115.5L5.2,121.5L3.1,127.5L0.4,133.5L-1.2,139.5L-0.8,145.5L1.6,151.5L3.4,157.5L3.6,163.5L3.6,169.5L4.0,175.5L5.7,181.5L8.5,187.5L10.8,193.5L11.8,199.5L11.7,205.5L12.1,211.5L13.3,217.5L16.1,223.5L19.4,229.5L20.9,235.5L22.8,241.5L25.3,247.5L27.3,253.5L31.8,259.5L38.2,265.5L44.4,271.5L43.8,277.5L46.0,283.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.85,strokeWidth:'1.4px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M28.7,4.5L27.2,10.5L25.9,16.5L25.5,22.5L26.3,28.5L26.9,34.5L26.5,40.5L24.6,46.5L21.4,52.5L17.7,58.5L14.5,64.5L12.1,70.5L11.2,79.5L9.1,85.5L6.1,91.5L2.7,97.5L0.3,103.5L-0.9,109.5L-1.6,115.5L-1.6,121.5L-1.7,127.5L-3.1,133.5L-5.3,139.5L-7.1,145.5L-6.9,151.5L-5.5,157.5L-3.3,163.5L-0.5,169.5L1.3,175.5L1.8,181.5L1.6,187.5L1.6,193.5L2.7,199.5L5.3,205.5L8.6,211.5L10.7,217.5L11.7,223.5L12.1,229.5L11.8,235.5L14.4,241.5L19.3,247.5L23.6,253.5L28.5,259.5L33.2,265.5L37.1,271.5L35.5,277.5L38.5,283.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.8,strokeWidth:'1.3px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M19.4,4.5L18.5,10.5L18.7,16.5L19.7,22.5L20.9,28.5L21.0,34.5L19.7,40.5L17.0,46.5L13.5,52.5L10.1,58.5L7.3,64.5L5.1,70.5L4.3,79.5L2.4,85.5L-0.3,91.5L-3.5,97.5L-6.2,103.5L-8.2,109.5L-9.8,115.5L-10.2,121.5L-9.7,127.5L-9.8,133.5L-10.5,139.5L-11.8,145.5L-12.6,151.5L-13.0,157.5L-12.7,163.5L-10.3,169.5L-7.3,175.5L-4.4,181.5L-2.5,187.5L-2.1,193.5L-2.6,199.5L-2.9,205.5L-1.8,211.5L0.1,217.5L3.2,223.5L6.6,229.5L8.5,235.5L11.1,241.5L13.7,247.5L14.8,253.5L17.6,259.5L22.5,265.5L29.0,271.5L30.5,277.5L35.4,283.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.75,strokeWidth:'1.2px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M15.1,7.5L13.9,13.5L12.1,19.5L10.3,25.5L8.9,31.5L8.3,37.5L8.3,43.5L8.1,49.5L7.5,55.5L5.4,61.5L1.5,67.5L-3.3,73.5L-8.4,82.5L-11.6,88.5L-13.1,94.5L-13.0,100.5L-12.4,106.5L-12.6,112.5L-14.2,118.5L-16.6,124.5L-19.2,130.5L-21.8,136.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.7,strokeWidth:'1.1px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M-19.4,157.5L-17.1,163.5L-14.6,169.5L-13.2,175.5L-12.8,181.5L-13.0,187.5L-13.4,193.5L-13.1,199.5L-11.4,205.5L-8.4,211.5L-5.3,217.5L-2.4,223.5L-0.2,229.5L0.1,235.5L1.4,241.5L3.7,247.5L5.5,253.5L9.4,259.5L15.3,265.5L22.1,271.5L23.1,274.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.7,strokeWidth:'1.1px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M2.0,13.5L0.8,19.5L0.4,25.5L0.7,31.5L1.1,37.5L1.4,43.5L0.7,49.5L-0.9,55.5L-4.1,61.5L-8.7,67.5L-13.6,73.5L-18.1,82.5L-20.7,88.5L-21.8,94.5L-21.5,100.5L-20.9,106.5L-21.2,112.5L-22.9,118.5L-25.3,124.5L-27.9,130.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.62,strokeWidth:'1.0px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M-28.5,160.5L-25.6,166.5L-22.9,172.5L-21.0,178.5L-20.0,184.5L-20.4,190.5L-21.0,196.5L-21.3,202.5L-20.3,208.5L-18.2,214.5L-15.4,220.5L-12.1,226.5L-9.0,232.5L-7.2,238.5L-2.9,244.5L-1.9,250.5L0.4,256.5L2.3,262.5L8.2,268.5L10.0,271.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.62,strokeWidth:'1.0px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M-4.1,16.5L-5.8,22.5L-7.8,28.5L-10.2,34.5L-12.3,40.5L-13.8,46.5L-14.9,52.5L-15.6,58.5L-16.7,64.5L-18.5,70.5L-20.9,79.5L-24.2,85.5L-27.9,91.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.55,strokeWidth:'0.9px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M-38.4,118.5L-38.8,124.5L-38.2,130.5L-37.7,136.5L-37.3,142.5L-36.4,148.5L-35.9,154.5L-36.5,160.5L-36.8,166.5L-37.0,172.5L-36.6,178.5L-35.3,184.5L-33.7,190.5L-31.4,196.5L-28.6,202.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.55,strokeWidth:'0.9px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M-20.7,223.5L-19.9,229.5L-20.5,235.5L-19.2,241.5L-16.5,247.5L-14.2,253.5L-10.0,259.5L-4.0,265.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.55,strokeWidth:'0.9px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M-18.1,22.5L-19.4,28.5L-20.6,34.5L-21.3,40.5L-21.6,46.5L-21.9,52.5L-22.5,58.5L-23.9,64.5L-26.4,70.5L-29.9,79.5L-33.8,85.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.5,strokeWidth:'0.85px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M-47.8,130.5L-47.3,136.5L-46.6,142.5L-45.3,148.5L-44.1,154.5L-44.0,160.5L-43.9,166.5L-44.1,172.5L-44.2,178.5L-43.9,184.5L-43.6,190.5L-43.1,193.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.5,strokeWidth:'0.85px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M-28.7,226.5L-26.6,232.5L-25.8,238.5L-22.1,244.5L-21.5,250.5L-19.1,256.5L-17.1,262.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.5,strokeWidth:'0.85px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M-29.1,31.5L-29.1,37.5L-29.0,43.5L-29.1,49.5L-29.5,55.5L-30.7,61.5L-33.2,67.5L-36.6,73.5L-40.9,82.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.45,strokeWidth:'0.8px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M-55.7,145.5L-53.7,151.5L-52.2,157.5L-51.7,163.5L-51.0,169.5L-50.8,175.5L-50.9,181.5L-51.2,187.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.45,strokeWidth:'0.8px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M-36.4,235.5L-32.4,241.5L-27.9,247.5L-25.3,253.5L-22.2,259.5" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.45,strokeWidth:'0.8px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          {/* Gulf of Mexico ripples */}
          <path d="M333.1,411.9L340.4,407.4L347.8,403.9L354.0,400.0L358.8,391.6L363.4,387.3L368.9,383.2L375.9,379.5L383.4,376.2L390.1,373.6L395.3,372.2L399.8,371.7L404.9,371.9L411.5,372.7L418.9,374.3L426.0,375.9L431.7,377.1L436.3,377.6L441.1,378.5L447.1,378.6L454.4,374.8L461.8,370.8L468.0,367.1L472.8,363.4L477.4,358.5L482.9,356.0L489.9,355.4L500.9,356.1L506.9,357.5L511.6,358.7L516.2,359.2L522.0,359.6L529.2,360.3L536.6,361.0L543.1,365.9L548.1,376.8L552.6,386.7L557.9,399.0L564.7,412.9L572.2,424.2L579.1,431.7L584.5,432.9L589.1,421.9L594.0,417.4L600.3,410.9L603.9,406.3" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.85,strokeWidth:'1.4px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M333.0,417.9L340.4,413.4L347.9,409.9L354.4,406.0L359.6,397.6L364.0,393.3L368.8,389.2L374.7,385.5L381.9,382.2L389.5,379.6L396.4,378.2L402.0,377.7L406.6,377.9L411.1,378.7L416.6,380.3L423.4,381.9L431.0,383.1L438.2,383.6L444.3,384.5L449.1,384.6L453.5,380.8L458.6,376.8L465.0,373.1L472.4,369.4L479.9,364.5L486.4,362.0L491.6,361.4L498.3,362.1L503.6,363.5L510.2,364.7L517.7,365.2L525.1,365.6L531.3,366.3L536.4,367.0L540.8,371.9L545.7,382.8L551.9,392.7L559.2,405.0L566.7,418.9L573.4,430.2L578.8,437.7L583.3,438.9L587.9,427.9L593.7,423.4L600.6,416.9L604.4,412.3" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.8,strokeWidth:'1.3px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M336.3,424.9L342.7,420.4L347.9,416.9L352.3,413.0L356.9,404.6L362.3,400.3L368.9,396.2L376.4,392.5L383.9,389.2L390.7,386.6L396.3,385.2L400.9,384.7L405.3,384.9L410.4,385.7L416.6,387.3L423.8,388.9L431.5,390.1L438.6,390.6L444.5,391.5L449.4,391.6L453.8,387.8L458.6,383.8L464.4,380.1L471.3,376.4L478.9,371.5L486.3,369.0L492.7,368.4L500.2,369.1L504.5,370.5L509.4,371.7L515.5,372.2L522.6,372.6L530.2,373.3L537.4,374.0L543.6,378.9L548.7,389.8L553.1,399.7L557.7,412.0L563.3,425.9L570.1,437.2L577.7,444.7L585.1,445.9L591.7,434.9L597.1,430.4L601.6,423.9L603.8,419.3" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.75,strokeWidth:'1.2px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M339.6,430.5L346.0,426.5L351.3,423.4L355.9,417.2L360.3,410.3L365.2,406.2L371.1,402.2L378.1,398.8L385.7,395.8L393.2,393.7L400.0,392.8L405.7,392.7L410.4,393.0L414.8,394.4L419.4,396.2L425.0,397.6L431.7,398.3L439.1,398.8L446.7,399.7L453.8,397.7L459.9,393.8L462.5,391.8" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.7,strokeWidth:'1.1px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M476.3,379.5L482.0,377.0L488.9,376.4L500.2,377.1L507.6,378.5L514.0,379.7L519.3,380.2L523.9,380.6L528.3,381.3L533.2,382.0L539.1,386.9L546.1,397.8L553.7,407.7L561.2,420.0L568.0,433.9L573.7,445.2L578.4,452.7L582.8,453.9L587.4,442.9L593.0,438.4" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.7,strokeWidth:'1.1px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M341.5,435.5L349.0,432.4L356.7,426.2L363.9,419.3L370.3,415.2L375.7,411.2L380.3,407.8L384.6,404.8L389.2,402.7L394.7,401.8L401.2,401.7L408.5,402.0L416.1,403.4L423.6,405.2L430.3,406.6L436.0,407.3L440.8,407.8L445.2,408.7L449.6,406.7L452.1,404.8" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.62,strokeWidth:'1.0px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M483.2,386.4L490.1,385.6L496.2,385.5L503.5,386.7L507.9,388.1L512.4,389.1L517.7,389.4L524.0,389.9L531.2,390.6L538.8,393.0L546.4,399.1L553.2,411.7L559.1,421.6L564.0,436.2L568.4,449.4L572.8,458.1L577.9,460.9L583.8,464.0L590.7,449.9" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.62,strokeWidth:'1.0px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M347.1,443.9L354.6,440.0L361.5,431.6L367.5,427.3L372.7,423.2L377.3,419.5L381.7,416.2L386.2,413.6L391.5,412.2L397.6,411.7L404.5,411.9L412.0,412.7L415.8,413.4" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.55,strokeWidth:'0.9px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M444.3,418.5L448.8,418.6L453.1,414.8L457.9,410.8L463.4,407.1L469.8,403.4L476.9,398.5L484.5,396.0L492.1,395.4L502.5,396.1L508.4,397.5L513.5,398.7L518.0,399.2L522.4,399.6L524.7,399.9" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.55,strokeWidth:'0.9px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M545.7,416.8L553.2,426.7L560.9,439.0L568.1,452.9L574.6,464.2L580.2,471.7L585.1,472.9L587.3,474.0" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.55,strokeWidth:'0.9px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M349.2,449.0L355.0,440.6L361.6,436.3L368.8,432.2L376.3,428.5L383.9,425.2L391.2,422.6L397.9,421.2L403.9,420.7L409.1,420.9L413.7,421.7" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.5,strokeWidth:'0.85px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M453.8,423.8L461.4,419.8L468.9,416.1L475.8,412.4L482.0,407.5L487.4,405.0L492.2,404.4L498.8,405.1L503.4,406.5L508.3,407.7L514.0,408.2" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.5,strokeWidth:'0.85px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M553.5,430.7L560.0,440.6L565.7,455.2L570.7,468.4L575.2,477.1L579.6,479.9L581.8,481.9" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.5,strokeWidth:'0.85px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M362.8,447.3L367.2,443.2L371.6,439.2L376.3,435.8L381.6,432.8L387.6,430.7L394.2,429.8L401.4,429.7L405.2,429.9" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.45,strokeWidth:'0.8px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M466.3,423.3L471.6,418.9L477.6,414.4L484.2,413.6L491.4,413.5L502.8,414.7L510.4,416.1L514.1,416.7" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.45,strokeWidth:'0.8px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
          <path d="M553.9,449.6L558.9,464.2L564.5,477.4L570.8,486.1L577.8,488.9" style={{fill:'none',stroke:'rgb(196,132,58)',strokeOpacity:0.45,strokeWidth:'0.8px',strokeLinecap:'round',strokeLinejoin:'round'}}/>
        </g>
      )}

      {/* Borders, state fills, and roads — sepia toned */}
      <g filter="url(#map-sepia)">
        {/* Individual state fills — slightly lighter than bg for contrast */}
        {!transparent && STATE_PATHS.map((d, i) => (
          <path key={i} d={d} fill="#2a1a0c" style={{ pointerEvents: 'none' }} />
        ))}

        {/* State borders — rendered without wobble so they appear immediately */}
        <path d={STATES_D} fill="none" stroke="#6b3e18" strokeWidth="0.7" strokeOpacity="0.7" style={{ pointerEvents: 'none' }} />

        {/* Outer nation border — prominent */}
        <path d={NATION_D} fill="none" stroke={transparent ? '#d6c9a8' : '#c4843a'} strokeWidth={transparent ? 1.5 : 2} strokeOpacity={transparent ? 0.8 : 0.9} style={{ pointerEvents: 'none' }} />

        {/* Roads and mountains — wobble filter for hand-drawn feel */}
        <g filter="url(#map-wobble)">
          {/* Roads — solid ink lines */}
          {roads.map((road, i) => {
            const a = positions.get(road.fromCityId)
            const b = positions.get(road.toCityId)
            if (!a || !b) return null
            const mx = (a.x + b.x) / 2
            const my = (a.y + b.y) / 2
            const dx = b.x - a.x
            const dy = b.y - a.y
            const len = Math.sqrt(dx * dx + dy * dy) || 1
            const sign = (road.fromCityId + road.toCityId) % 2 === 0 ? 1 : -1
            const bendAmount = len * 0.08
            const cx = mx + sign * (-dy / len) * bendAmount
            const cy = my + sign * (dx / len) * bendAmount
            return (
              <path
                key={i}
                d={`M ${a.x} ${a.y} Q ${cx} ${cy} ${b.x} ${b.y}`}
                fill="none"
                stroke="#b07830" strokeWidth="1" strokeOpacity="0.6" strokeDasharray="4 3"
                style={{ pointerEvents: 'none' }}
              />
            )
          })}

          {/* Hand-drawn mountain ranges — Cascades and Rockies */}
          {!simplified && MOUNTAIN_POSITIONS.map((pos, i) => (
            <use key={`mt-${i}`} href="#mt-icon"
              x={pos.x - 20} y={pos.y - 21}
              width="40" height="21"
              color="#8b6040" opacity="0.78"
              style={{ pointerEvents: 'none' }}
            />
          ))}
        </g>
      </g>


      {/* Passable roads — rendered outside sepia filter so green stays vivid */}
      {reachableCityIds != null && (
        <g filter="url(#map-wobble)">
          {roads.map((road, i) => {
            const a = positions.get(road.fromCityId)
            const b = positions.get(road.toCityId)
            if (!a || !b) return null
            const fromReachable = road.fromCityId === currentCityId || reachableCityIds.has(road.fromCityId)
            const toReachable   = road.toCityId   === currentCityId || reachableCityIds.has(road.toCityId)
            if (!fromReachable || !toReachable) return null
            const mx = (a.x + b.x) / 2
            const my = (a.y + b.y) / 2
            const dx = b.x - a.x
            const dy = b.y - a.y
            const len = Math.sqrt(dx * dx + dy * dy) || 1
            const sign = (road.fromCityId + road.toCityId) % 2 === 0 ? 1 : -1
            const bendAmount = len * 0.08
            const cx = mx + sign * (-dy / len) * bendAmount
            const cy = my + sign * (dx / len) * bendAmount
            return (
              <path
                key={`reach-${i}`}
                d={`M ${a.x} ${a.y} Q ${cx} ${cy} ${b.x} ${b.y}`}
                fill="none"
                stroke="#ffffff" strokeWidth="1.5" strokeOpacity="0.55" strokeDasharray="4 3"
                style={{ pointerEvents: 'none' }}
              />
            )
          })}
        </g>
      )}

      {/* City nodes */}
      {cities.map(city => {
        const pos = positions.get(city.id)
        if (!pos) return null
        const isSelected    = selectedCityId === city.id
        const isCurrent     = currentCityId  === city.id
        const isHome        = homeCityId     === city.id
        const isReachable   = reachableCityIds?.has(city.id) ?? false
        const isOnPath      = pathCityIds?.has(city.id) ?? false
        const inMoveMode    = reachableCityIds !== null && reachableCityIds !== undefined
        const isUnreachable = inMoveMode && !isReachable && !isCurrent && !isOnPath && !isHome

        const fill = city.ownerColor ?? '#78716c'
        const r = TIER_RADIUS[city.populationTier ?? 'medium'] ?? 8
        const borderColor = isSelected  ? '#fbbf24'
                          : isOnPath    ? '#fb923c'
                          : isCurrent   ? '#ffffff'
                          : isReachable ? '#4ade80'
                          :               '#d4a855'
        const labelColor  = isCurrent   ? '#ffffff'
                          : isOnPath    ? '#fdba74'
                          : isReachable ? '#86efac'
                          :               '#e7d5a8'
        return (
          <g
            key={city.id}
            onClick={() => onCityClick?.(city.id)}
            style={{ cursor: 'pointer' }}
            opacity={isUnreachable ? 0.3 : 1}
          >
            {/* Path / destination glow ring */}
            {isOnPath && !isSelected && (
              <circle cx={pos.x} cy={pos.y} r={r + 5} fill="none" stroke="#fb923c" strokeWidth="1.5" strokeOpacity="0.7" />
            )}
            {isSelected && (
              <circle cx={pos.x} cy={pos.y} r={r + 6} fill="none" stroke="#fbbf24" strokeWidth="2" strokeOpacity="0.8" />
            )}
            {/* Reachable glow ring */}
            {isReachable && !isOnPath && !isSelected && (
              <circle cx={pos.x} cy={pos.y} r={r + 6} fill="none" stroke="#4ade80" strokeWidth="1.5" strokeOpacity="0.7" />
            )}
            {/* Coastal highlight ring — teal */}
            {highlightCoastal && city.isCoastal && (
              <circle cx={pos.x} cy={pos.y} r={r + 11} fill="none" stroke="#2dd4bf" strokeWidth="2"
                strokeOpacity="0.85" />
            )}
            {/* Home base ring — amber dashed */}
            {isHome && (
              <circle cx={pos.x} cy={pos.y} r={r + 9} fill="none" stroke="#f59e0b" strokeWidth="1.5"
                strokeDasharray="3 2" strokeOpacity="0.9" />
            )}
            {/* "You are here" ring */}
            {isCurrent && (
              <circle cx={pos.x} cy={pos.y} r={r + 7} fill="none" stroke="#ffffff" strokeWidth="2" strokeOpacity="0.5" />
            )}
            <rect
              x={pos.x - r / Math.SQRT2} y={pos.y - r / Math.SQRT2}
              width={r * Math.SQRT2} height={r * Math.SQRT2}
              transform={`rotate(45, ${pos.x}, ${pos.y})`}
              fill={fill}
              stroke={borderColor}
              strokeWidth={isSelected || isCurrent || isOnPath ? 2.5 : isReachable ? 2 : 1.5}
            />
            <text
              x={pos.x} y={pos.y + 19}
              textAnchor="middle"
              fill={labelColor}
              fontSize="7.5"
              fontFamily="'Courier New', Courier, monospace"
              fontWeight={isCurrent || isReachable || isOnPath || isHome ? 'bold' : 'normal'}
              style={{ pointerEvents: 'none' }}
            >
              {city.name.length > 13 ? city.name.slice(0, 12) + '…' : city.name}
            </text>
            {isHome && (
              <text x={pos.x} y={pos.y + 27} textAnchor="middle"
                fill="#f59e0b" fontSize="6" fontFamily="'Courier New', Courier, monospace" style={{ pointerEvents: 'none' }}>
                ⌂ HOME
              </text>
            )}
            {/* Stockpile badge */}
            {!simplified && (cityStockpiles?.get(city.id) ?? 0) > 0 && (
              <g style={{ pointerEvents: 'none' }}>
                <rect x={pos.x + 4} y={pos.y - r - 8} width={14} height={9} rx={2}
                  fill="#14532d" stroke="#4ade80" strokeWidth="0.8" />
                <text x={pos.x + 11} y={pos.y - r - 1.5} textAnchor="middle"
                  fill="#86efac" fontSize="5.5" fontFamily="sans-serif" fontWeight="bold">
                  {cityStockpiles!.get(city.id)}
                </text>
              </g>
            )}
          </g>
        )
      })}

      {/* Player tokens — small circles offset above their city */}
      {(simplified ? playerTokens.filter(t => t.isMe) : playerTokens).map((token, i) => {
        const pos = positions.get(token.cityId)
        if (!pos) return null
        const offsetX = (i % 3 - 1) * 10
        return (
          <circle
            key={`${token.playerId}-${token.cityId}-${i}`}
            cx={pos.x + offsetX} cy={pos.y - 14} r={5}
            fill={token.color}
            stroke={token.isMe ? '#fff' : '#555'}
            strokeWidth={token.isMe ? 2 : 1}
          />
        )
      })}
    </svg>
  )
}
