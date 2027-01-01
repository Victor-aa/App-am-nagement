import { useEffect, useRef, useState } from 'react'
import { octetsVehicule } from '../etat/etat'
import { originaux } from '../modele/originaux'
import type { Projet, Vehicule } from '../modele/types'
import { apercu } from '../scene/apercus'

/** Image livrée avec un véhicule du catalogue : le dessiner demanderait de charger son modèle 3D entier. */
const livree = (s: Vehicule | Projet) => {
  if ('instances' in s || s.perso || s.maquette || s.habille) return null
  const o = originaux.get(s.id.replace(/^exemple-/, ''))
  return o?.fichier && JSON.stringify(o.dimensions) === JSON.stringify(s.dimensions) ? `./vehicules/apercus/${o.id}.webp` : null
}

/** Image d'un véhicule ou d'un projet, dessinée seulement quand elle arrive à l'écran. */
export function Apercu({ sujet }: { sujet: Vehicule | Projet }) {
  const cadre = useRef<HTMLSpanElement>(null)
  const [image, setImage] = useState('')
  const [manque, setManque] = useState(false)
  const prete = manque ? null : livree(sujet)
  useEffect(() => {
    if (prete) return
    let fini = false
    const o = new IntersectionObserver((l) => {
      if (!l.some((x) => x.isIntersecting)) return
      o.disconnect()
      apercu(sujet, octetsVehicule).then((u) => { if (!fini) setImage(u) }).catch((e) => console.error('Aperçu impossible', e))
    }, { rootMargin: '200px' })
    o.observe(cadre.current!)
    return () => { fini = true; o.disconnect() }
  }, [sujet, prete])
  return <span className="apercu" ref={cadre}>{prete ? <img src={prete} alt="" loading="lazy" onError={() => setManque(true)} /> : image && <img src={image} alt="" />}</span>
}
