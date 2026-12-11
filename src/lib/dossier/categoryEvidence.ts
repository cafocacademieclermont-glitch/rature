// Resolve categories only when syntax provides positive evidence; never discard the term.
export function reconcileCategories(term:string,types:string[]):string[]{
 const digits=term.replace(/\D/g,'');
 if(/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(term))return ['EMAIL'];
 if(/^(?:\+\d[\d ().-]+|0[1-9][\d .-]+)$/u.test(term)&&digits.length>=9&&digits.length<=15&&types.includes('TELEPHONE'))return ['TELEPHONE'];
 return types;
}
