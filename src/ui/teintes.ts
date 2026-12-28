// Une couleur par meuble, la même dans les plans de découpe et dans la notice de montage.
const TEINTES = ['#cfe0d5', '#f2dcc4', '#d3e0ea', '#efe3b8', '#e9d5dc', '#dbe0c2', '#dcd8ea', '#f0d0c4']
export const lettreDe = (repere: string) => repere.replace(/\d+$/, '')
export const teinte = (repere: string) => TEINTES[(lettreDe(repere).charCodeAt(0) - 65 + TEINTES.length) % TEINTES.length]
