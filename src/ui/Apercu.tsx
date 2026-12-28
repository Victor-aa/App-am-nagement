import { useEffect, useRef, useState } from 'react'
import { octetsVehicule } from '../etat/etat'
import type { Projet, Vehicule } from '../modele/types'
import { apercu } from '../scene/apercus'

/** Image d'un véhicule ou d'un projet, dessinée seulement quand elle arrive à l'écran. */
export function Apercu({ sujet }: { sujet: Vehicule | Projet }) {
  const cadre = useRef<HTMLSpanElement>(null)
  const [image, setImage] = useState('')
  useEffect(() => {
    let fini = false
    const o = new IntersectionObserver((l) => {
      if (!l.some((x) => x.isIntersecting)) return
      o.disconnect()
      apercu(sujet, octetsVehicule).then((u) => { if (!fini) setImage(u) }).catch((e) => console.error('Aperçu impossible', e))
    }, { rootMargin: '200px' })
    o.observe(cadre.current!)
    return () => { fini = true; o.disconnect() }
  }, [sujet])
  return <span className="apercu" ref={cadre}>{image && <img src={image} alt="" />}</span>
}
