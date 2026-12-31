/* FineDust Works — small behaviours shared by every page. */
(() => {
  "use strict";
  const C = window.FDContent, R = window.FDRender;

  /* home: refresh the prerendered grid from the live content, so new projects
     show up without a redeploy. If it can't be fetched the snapshot stays. */
  const works = document.getElementById("work");
  if (works) C.projects().then((list) => { if (list.length) C.swap(works, R.workItems(list)); }).catch(() => {});

  /* mail link: copy the address too (mailto still opens) */
  const mail = document.querySelector(".mail");
  const copied = document.getElementById("copied");
  if (mail && navigator.clipboard) {
    let timer;
    mail.addEventListener("click", () => {
      navigator.clipboard.writeText(mail.textContent.trim()).then(() => {
        copied.textContent = "주소를 복사했습니다";
        clearTimeout(timer);
        timer = setTimeout(() => { copied.textContent = ""; }, 2000);
      }, () => {});
    });
  }

  const year = document.getElementById("year");
  if (year) year.textContent = new Date().getFullYear();
})();
