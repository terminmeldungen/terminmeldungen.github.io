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
  const next=byId("report-next"),back=byId("report-back");
  let step=0;
  let id=crypto.randomUUID();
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
  const reason=form.elements.note;
  const screenshot=form.elements.screenshot;
  const qualityReason=form.elements.qualityReason;
  const qualityRequested=()=>form.elements.qualityReview.value==="Ja";
  function validateDetails(){
    reason.setCustomValidity(reason.value.trim() ? "" : "Bitte beschreibe den Grund.");
    let message="";
    if(qualityRequested()){
      if(!qualityReason.value.trim())message="Bitte erkläre kurz, warum das Gespräch nachgehört werden sollte.";
      else if(reason.value.trim().length+qualityReason.value.trim().length>850)message="Der Grund und diese Begründung dürfen zusammen höchstens 850 Zeichen lang sein.";
    }
    qualityReason.setCustomValidity(message);
  }
  function syncQualityReason(){
    const show=qualityRequested();
    byId("report-quality-reason").hidden=!show;
    qualityReason.disabled=!show;
    validateDetails();
  }
  reason.oninput=validateDetails;
  qualityReason.oninput=validateDetails;
  for(const choice of form.elements.qualityReview)choice.onchange=syncQualityReason;
  screenshot.onchange=()=>{
    const file=screenshot.files[0];
    const valid=!file || (file.size<=5*1024*1024 && /\.(png|jpe?g|webp)$/i.test(file.name));
    screenshot.setCustomValidity(valid ? "" : "Wähle ein Bild als PNG, JPG oder WebP mit höchstens 5 MB.");
    if(!valid)screenshot.reportValidity();
  };
  back.onclick=()=>showStep(step-1);
  form.onsubmit=async event=>{
    event.preventDefault();
    if(step===steps.length-1)validateDetails();
    const invalid=validation(step);
    if(invalid){invalid.reportValidity();return;}
    if(step<steps.length-1){showStep(step+1);return;}
    const issue=steps.map((_,index)=>validation(index)).findIndex(Boolean);
    if(issue>=0){showStep(issue);validation(issue)?.reportValidity();return;}
    const payload=new FormData(form);
    // Keep the existing intake category and send the free text and answers in the report details.
    payload.set("reason","Sonstiges");
    const details=[
      "Grund: "+reason.value.trim(),
      "Ohne eigenes Verschulden: bestätigt.",
      "Qualitätsprüfung des Gesprächs gewünscht: "+payload.get("qualityReview")+".",
    ];
    if(qualityRequested())details.push("Warum das Gespräch nachgehört werden sollte: "+qualityReason.value.trim());
    payload.set("note",details.join("\n\n"));
    payload.delete("noFault");
    payload.delete("qualityReview");
    payload.delete("qualityReason");
    payload.set("linkToken",token);
    payload.set("id",id);
    const controls=[...form.elements].filter(control=>!control.disabled);
    controls.forEach(control=>{control.disabled=true;});
    status.textContent="Meldung wird gesendet …";
    try {
      const response=await fetch("https://gaoihgqhnoooljlfhxgw.supabase.co/functions/v1/terminmeldung",{method:"POST",body:payload});
      const result=await response.json();
      if(!response.ok || !result.submitted)throw Error(result.error||"Meldung konnte nicht gesendet werden.");
      form.reset();
      form.hidden=true;
      again.hidden=false;
      status.textContent="Danke. Deine Meldung ist im Postfach für Absagen eingegangen.";
      again.focus();
    } catch(error){status.textContent=error.message;}
    finally{
      controls.forEach(control=>{control.disabled=false;});
      syncQualityReason();
    }
  };
  again.onclick=()=>{
    id=crypto.randomUUID();
    again.hidden=true;
    form.hidden=false;
    showStep(0);
  };
  form.hidden=false;
  showStep(0,false);
})();

