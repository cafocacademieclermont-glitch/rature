export function pdfTextStatus(text:string,images:number,coverage=1):'text'|'partial'|'empty' {
 const count=text.replace(/\s/gu,'').length;
 if(!count)return 'empty';
 if(images>0&&(count<80||images>=10&&count/images<20)&&!(count>=15&&images<10&&coverage<0.05))return 'partial';
 return count<15?'empty':'text';
}
