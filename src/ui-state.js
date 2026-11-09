// Only non-secret working forms are retained, in memory, across UI redraws.
const forms=new Set(['create-form','vote-form','eligibility-form','settings-form','grant-form','audit-form','profile-form']);
export class FormDrafts {
  constructor(){this.values=new Map();}
  key(form,context){return `${context}:${form}`;}
  capture(root,context){
    for(const form of root.querySelectorAll('form[id]')) {
      if(!forms.has(form.id))continue;
      const fields={};
      for(const input of form.querySelectorAll('input[id],textarea[id],select[id]')) {
        if(['password','file'].includes(input.type))continue;
        fields[input.id]=['checkbox','radio'].includes(input.type)?input.checked:input.value;
      }
      this.values.set(this.key(form.id,context),fields);
    }
  }
  restore(root,context){
    for(const form of root.querySelectorAll('form[id]')) {
      const fields=this.values.get(this.key(form.id,context));if(!fields)continue;
      for(const input of form.querySelectorAll('input[id],textarea[id],select[id]')) {
        if(!(input.id in fields)||['password','file'].includes(input.type))continue;
        if(['checkbox','radio'].includes(input.type))input.checked=fields[input.id];else input.value=fields[input.id];
      }
    }
  }
  clear(form,context){this.values.delete(this.key(form,context));}
}

export function parseAddresses(text){
  const values=text.split(/[\s,，;；]+/).filter(Boolean);
  return [...new Set(values.map(s=>s.toLowerCase()))];
}
export function partition(values,size=150){return Array.from({length:Math.ceil(values.length/size)},(_,i)=>values.slice(i*size,(i+1)*size));}
