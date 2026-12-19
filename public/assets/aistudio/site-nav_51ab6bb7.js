(() => {
  if (document.getElementById("site-bottom-nav")) return;
  const path = location.pathname.toLowerCase();
  const section = path.endsWith("/parent.html")
    ? "parent"
    : path.endsWith("/admin") || path.endsWith("/admin.html") || path.startsWith("/admin/")
      ? "admin"
      : path.endsWith("/student.html") || path.endsWith("/index.html")
      ? "student"
      : "home";
  const links = [
    { key: "home", href: "home.html", icon: "assets/restart-logo.svg", label: "الرئيسية" },
    { key: "student", href: "student.html", icon: "assets/restart-logo.svg", label: "واجهة الطلاب" },
    { key: "parent", href: "parent.html", icon: "assets/restart-logo.svg", label: "لوحة ولي الأمر" },
    { key: "admin", href: "admin.html", icon: "assets/restart-logo.svg", label: "لوحة التحكم" },
  ];
  const nav = document.createElement("nav");
  nav.id = "site-bottom-nav";
  nav.className = "site-bottom-nav";
  nav.setAttribute("aria-label", "التنقل بين صفحات المنصة");
  nav.innerHTML = `<div class="site-bottom-nav__inner">${links.map((link) =>
    `<a href="${link.href}"${link.key === section ? ' aria-current="page"' : ""}><span class="site-bottom-nav__icon" aria-hidden="true"><img src="${link.icon}" alt=""></span><span>${link.label}</span></a>`
  ).join("")}</div>`;
  document.body.appendChild(nav);
})();
