"use strict";
(() => {
  const byId=id=>document.getElementById(id);
  const token=location.hash.slice(1);
  const form=byId("report-form");
  const status=byId("report-status");
  const again=byId("report-again");
  if(!/^[a-f0-9]{64}$/.test(token)){
    status.textContent="Dieser Meldelink ist unvollständig.";
    return;
  }
  const steps=[...form.querySelectorAll("[data-step]")];
  const next=byId("report-next"),back=byId("report-back"),preview=byId("report-preview");
  const ocrStatus=byId("report-ocr-status");
  const removeImage=byId("report-remove-image");
  const screenshot=form.elements.screenshot;
  const customerFields={customer:"Name",postal:"PLZ",day:"Datum"};
  let step=0;
  let id=crypto.randomUUID();
  let objectUrl="";
  let screenshotVersion=0;
  function showStep(index,focus=true){
    step=index;
    steps.forEach((section,i)=>{section.hidden=i!==index;});
    byId("funnel-indicator").textContent="Schritt "+(index+1)+" von "+steps.length;
    form.querySelector("progress").value=index+1;
    next.textContent=index===steps.length-1 ? "Meldung abschicken" : "Weiter";
    back.hidden=index===0;
    status.textContent="";
    if(focus)steps[index].querySelector("h2").focus();
  }
  function validation(index) {
    for(const input of steps[index].querySelectorAll("input,select,textarea")){
      if(!input.checkValidity())return input;
    }
    return null;
  }
  function syncNote(){
    const required=form.elements.reason.value==="Sonstiges";
    form.elements.note.required=required;
    byId("report-note-label").textContent=required ? "Pflichtfeld" : "optional";
  }
  form.elements.reason.onchange=syncNote;
  function showScreenshot(){
    const file=screenshot.files[0];
    const valid=!file || (file.size<=5*1024*1024 && /\.(png|jpe?g|webp)$/i.test(file.name));
    screenshot.setCustomValidity(valid ? "" : "Wähle ein Bild als PNG, JPG oder WebP mit höchstens 5 MB.");
    if(objectUrl)URL.revokeObjectURL(objectUrl);
    objectUrl=file && valid ? URL.createObjectURL(file) : "";
    preview.hidden=!objectUrl;
    removeImage.hidden=!file;
    if(objectUrl)preview.src=objectUrl;else preview.removeAttribute("src");
    return file && valid ? file : null;
  }
  screenshot.onchange=async()=>{
    const version=++screenshotVersion;
    const file=showScreenshot();
    ocrStatus.textContent="";
    if(!file){
      if(screenshot.files.length)screenshot.reportValidity();
      return;
    }
    ocrStatus.textContent="Screenshot wird gelesen …";
    try {
      const fields=await window.calendarScreenshot.recognize(file);
      if(version!==screenshotVersion)return;
      const filled=[];
      for(const [key,label] of Object.entries(customerFields)){
        if(fields[key] && !form.elements[key].value.trim()){
          form.elements[key].value=fields[key];
          filled.push(label);
        }
      }
      ocrStatus.textContent=filled.length
        ? "Übernommen: "+filled.join(", ")+". "+(fields.dayInferred && filled.includes("Datum") ? "Das Jahr ist ein Vorschlag. " : "")+"Bitte prüfen und fehlende Angaben ergänzen."
        : "Keine weiteren Angaben sicher erkannt. Du kannst die Felder von Hand ausfüllen.";
    } catch {
      if(version===screenshotVersion)ocrStatus.textContent="Der Screenshot konnte nicht gelesen werden. Du kannst die Angaben von Hand eintragen.";
    }
  };
  removeImage.onclick=()=>{
    screenshotVersion++;
    screenshot.value="";
    showScreenshot();
    ocrStatus.textContent="";
    screenshot.focus();
  };
  back.onclick=()=>showStep(step-1);
  form.onsubmit=async event=>{
    event.preventDefault();
    syncNote();
    const invalid=validation(step);
    if(invalid){invalid.reportValidity();return;}
    if(step<steps.length-1){showStep(step+1);return;}
    const issue=steps.map((_,index)=>validation(index)).findIndex(Boolean);
    if(issue>=0){showStep(issue);validation(issue)?.reportValidity();return;}
    const payload=new FormData(form);
    payload.set("linkToken",token);
    payload.set("id",id);
    const controls=[...form.elements];
    controls.forEach(control=>{control.disabled=true;});
    status.textContent="Meldung wird gesendet …";
    try {
      const response=await fetch("https://gaoihgqhnoooljlfhxgw.supabase.co/functions/v1/terminmeldung",{method:"POST",body:payload});
      const result=await response.json();
      if(!response.ok || !result.submitted)throw Error(result.error||"Meldung konnte nicht gesendet werden.");
      screenshotVersion++;
      form.reset();
      showScreenshot();
      ocrStatus.textContent="";
      form.hidden=true;
      again.hidden=false;
      status.textContent="Danke. Deine Meldung ist im Postfach für Absagen eingegangen.";
      again.focus();
    } catch(error){status.textContent=error.message;}
    finally{controls.forEach(control=>{control.disabled=false;});}
  };
  again.onclick=()=>{
    id=crypto.randomUUID();
    again.hidden=true;
    form.hidden=false;
    syncNote();
    showStep(0);
  };
  form.hidden=false;
  showStep(0,false);
})();

