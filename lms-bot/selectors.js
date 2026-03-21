

export const SELECTORS = {
  emailInput: 'input[name="email"]',
  passwordInput: 'input[name="password"]',
  loginBtn: 'button:has-text("Login")',

  coursesBtn: 'text=Courses',
  courseMoreBtn: 'text=More Detail',

  lessonsMenu: 'text=Lessons',
  lessonsList: 'text=Lessons',
  sectionItem: '.pagination a, .pagination button, a.page-link, button.page-link, [role="tab"], .nav-link',

  lectureItem: 'a[href*="lecture"], a[href*="lesson"], table a',
  lectureIframe: 'iframe',

  downloadBtn: 'button:has-text("Download"), a:has-text("Download"), [aria-label*="Download" i], [title*="Download" i]',
};