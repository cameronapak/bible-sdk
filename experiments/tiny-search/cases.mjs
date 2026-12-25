export function targetIndices(refs, target) {
  const matches = new Set()
  for (const part of target.split(' ')) {
    const [first, end] = part.split('-')
    const from = refs.indexOf(first), to = end ? refs.indexOf(first.replace(/\d+$/, end)) : from
    if (from < 0 || to < from) throw Error(part)
    for (let i = from; i <= to; i++) matches.add(i)
  }
  return matches
}

// First 18: original single-verse checks. Next 24: blind prompts with proxy
// passages, not reader judgments. A hit is any verse in a listed range.
export const cases = [
  ['love your enemies', 'MAT.5.44'],
  ['Jesus wept', 'JHN.11.35'],
  ['the lord is my shepherd', 'PSA.23.1'],
  ['faith without works', 'JAS.2.26'],
  ['a time to be born', 'ECC.3.2'],
  ['in the beginning God created', 'GEN.1.1'],
  ['how do I stop worrying about tomorrow', 'MAT.6.34'],
  ['what should I do when I am anxious', 'PHP.4.6'],
  ['God is close to people with broken hearts', 'PSA.34.18'],
  ['being kind to people who hate you', 'LUK.6.27'],
  ['forgive people as God forgave you', 'EPH.4.32'],
  ['rest for exhausted people carrying heavy loads', 'MAT.11.28'],
  ['money is the source of all kinds of evil', '1TI.6.10'],
  ['nothing can separate us from Gods love', 'ROM.8.39'],
  ['a gentle reply calms anger', 'PRO.15.1'],
  ['Jesus feeding a crowd of five thousand', 'MAT.14.21'],
  ['a father welcomes his runaway son home', 'LUK.15.20'],
  ['a stranger helps an injured traveler', 'LUK.10.33'],
  ['How can I make peace after hurting a friend?', 'MAT.5.23-24 ROM.12.18'],
  ['a lamp to my feet', 'PSA.119.105'],
  ['The friends who lowered a man through the roof', 'MRK.2.3-5 LUK.5.18-20'],
  ['What if my prayers seem unanswered?', 'PSA.13.1-6 PSA.22.1-2 HAB.1.2'],
  ['slow to speak', 'JAS.1.19'],
  ['Someone who climbed a tree to see Jesus', 'LUK.19.2-5'],
  ['How do I help without showing off?', 'MAT.6.1-4'],
  ['the fruit of the Spirit', 'GAL.5.22-23'],
  ['A prophet who ran away from his assignment', 'JON.1.1-3 JON.1.10'],
  ['When I feel too young to lead', 'JER.1.6-8 1TI.4.12'],
  ['iron sharpens iron', 'PRO.27.17'],
  ['A widow gives away her last coins', 'MRK.12.41-44 LUK.21.1-4'],
  ['How should we treat newcomers from another country?', 'LEV.19.33-34 DEU.10.18-19 EXO.22.21'],
  ['the valley of dry bones', 'EZK.37.1-14'],
  ['A king deciding which mother a baby belongs to', '1KI.3.16-28'],
  ['I feel jealous when dishonest people succeed', 'PSA.73.2-5 PSA.37.1-2 PRO.24.19-20'],
  ['treasure in jars of clay', '2CO.4.7'],
  ['The disciples are terrified during a storm', 'MAT.8.23-27 MRK.4.35-41 LUK.8.22-25'],
  ['Can a person be honest with God about anger?', 'JON.4.1-4 JON.4.9 JOB.7.11 PSA.142.1-2'],
  ['the armor of God', 'EPH.6.10-18'],
  ['Someone asking for wisdom instead of riches', '1KI.3.5-13 2CH.1.7-12'],
  ['How should I respond to gossip?', 'PRO.20.19 PRO.26.20 PRO.11.13 LEV.19.16'],
  ['the bread of life', 'JHN.6.35 JHN.6.48'],
  ['Two people recognize Jesus over a meal', 'LUK.24.28-35'],
]
