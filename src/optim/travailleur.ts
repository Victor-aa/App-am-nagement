import { calculerPlans, type Demande } from './plan'

self.onmessage = (e: MessageEvent<Demande>) => self.postMessage(calculerPlans(e.data))
