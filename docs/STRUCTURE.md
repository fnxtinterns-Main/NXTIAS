# NXT IAS — Project Directory Structure

```text
NXTIAS/
├── .dockerignore
├── .env.example
├── .gitattributes
├── .github/workflows/ci.yml
├── Dockerfile
├── docker-compose.yml
├── package.json
├── tailwind.config.js
├── README.md
├── CHANGELOG.md
├── docs/
│   ├── LAUNCH_REPORT.md
│   └── STRUCTURE.md
├── deploy/
│   ├── README_DEPLOY.md
│   ├── gunicorn.conf.py
│   ├── nginx/
│   │   ├── nxtias.conf
│   │   └── nxtias.compose.conf
│   ├── scripts/
│   │   ├── backup.sh
│   │   ├── deploy.sh
│   │   └── restore.sh
│   └── systemd/
│       └── nxtias.service
├── backend/
│   ├── manage.py
│   ├── pytest.ini
│   ├── requirements/
│   │   ├── base.txt
│   │   ├── dev.txt
│   │   └── prod.txt
│   ├── locale/
│   │   └── hi/LC_MESSAGES/django.{po,mo}
│   ├── nxtias/
│   │   ├── settings/{base,dev,prod}.py
│   │   ├── urls.py
│   │   └── wsgi.py
│   └── academy/
│       ├── admin.py
│       ├── urls.py
│       ├── models/{__init__,assessments,classes,content,courses,payments,system,users}.py
│       ├── migrations/0001..0010
│       ├── management/commands/{backup_db,seed_nxtias}.py
│       ├── public/{about,ai_pilot,classes,contact,course_detail,courses,current_affairs,enroll,home,legal,login,mains,resources,urls}.py
│       ├── student/{dashboard,doubts,invoices,mains,profile,take_test,test_result,tests_list,urls}.py
│       ├── teacher/{attendance,dashboard,doubts,go_live,mains_review,notes,recordings,test_builder,urls}.py
│       ├── admin_panel/{audit_logs,batches,coupons,courses,current_affairs_cms,dashboard,refunds,roles,sessions,urls}.py
│       ├── api/{admin_stats,auth,health,urls}.py
│       ├── shared/{auth_jwt,common,logging_json,middleware,notifications,payments,permissions,schemas,security,sitemaps}.py
│       ├── shared/ai/gemini.py
│       ├── shared/services/{calendar,coupons,invoice,scoring}.py
│       └── tests/{conftest,test_admin_panel,test_ai,test_content_accounts_ai,test_enhancements,test_payments,test_public,test_security,test_student,test_teacher}.py
└── frontend/
    ├── static/
    │   ├── site.webmanifest
    │   ├── css/{tokens.css,input.css,app.min.css,{public,student,teacher,admin_panel}/*.css}
    │   ├── images/{nxt-ias-logo.jpg,nxt-ias-hero-banner.{jpg,webp},favicon.ico,favicon-32x32.png,apple-touch-icon.png}
    │   └── js/{htmx.min.js,shared/ui.js,{public,student,teacher,admin_panel}/*.js}
    └── templates/
        ├── layouts/{public,student,teacher,admin_panel}.html
        ├── components/{_course_card,_empty_state,_faculty_card,_faq,_footer,_navbar_public,_pagination,_stat_card,_toast}.html
        ├── partials/{course_grid,essay_report,recording_card,schedule_table}.html
        ├── errors/{403,404,500}.html
        ├── registration/password_reset_{complete,confirm,done,form}.html
        ├── public/*.html
        ├── student/*.html
        ├── teacher/*.html
        └── admin_panel/*.html
```
