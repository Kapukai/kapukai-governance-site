"""Run an offline Chromium against the built map. Requires Playwright.
Set CHROMIUM_PATH for a system Chromium, or install Playwright Chromium first.
No source sites or interview links are opened by this test.
"""
import os,sys
from pathlib import Path
from playwright.sync_api import sync_playwright
base=Path(__file__).resolve().parent
path=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else base.parent/'public/forms/index.html'
report={'pilot': ['US-OR-41067-CIRCUIT'], 'research': ['US-FL-12057-CIRCUIT', 'US-CA-06037-CHATSWORTH'], 'approved_filing_routes': 0}
pilot=report['pilot'][0]
interview='https://kapukai-parenting-interview.vercel.app/'
def scope(state,court=None):
    assert t.is_visible('#directoryShell') and t.is_hidden('#landing')
    assert t.input_value('#state')==state,(state,t.input_value('#state'))
    if state=='US-OR':
        assert t.input_value('#county')==court
    if state in ('US-FL','US-CA'):
        assert t.input_value('#localCourt')==(court or '')
    assert t.locator('#startOr').count()==int(court==pilot), (state,court)
    if court==pilot:
        assert t.get_attribute('#startOr','href')==interview
        assert t.is_visible('#startOr')
    assert not t.locator('#directoryShell a').evaluate_all("""xs=>xs.some(x=>!x.href.startsWith('https://')||x.target!=='_blank'||!x.rel.includes('noreferrer'))""")
    assert t.inner_text('#panel') and 'undefined' not in t.inner_text('#directoryShell')
def visible(selector):
    return t.locator(selector).evaluate('e=>{const b=e.getBoundingClientRect();return b.top>=0 && b.bottom<=innerHeight+1 && b.right<=innerWidth+1 && b.left>=0}')
def fits():
    assert t.evaluate('document.documentElement.scrollWidth<=innerWidth')
def home():
    t.click('#toMap')
    assert t.is_visible('#landing') and not t.locator('#startOr').count()
    assert t.input_value('#findPlace')==''
    fits()
def pick(code,keyboard=None):
    area=t.locator(f'[data-map="{code}"]')
    if keyboard:
        area.focus()
        t.keyboard.press(keyboard)
    else:
        area.locator('text').click()
    assert t.inner_text('#picked h2')==names[code],(code,t.inner_text('#picked h2'))
    assert t.locator('[data-map][aria-pressed=true]').count()==1
    assert area.get_attribute('aria-pressed')=='true'
    assert visible('#picked'),(code,t.locator('#picked').bounding_box(),t.viewport_size)
    assert t.evaluate("document.activeElement.id==='picked'")
def search(term,first,enter=False,inside=False):
    q,results=('#search','#matches') if inside else ('#findPlace','#foundPlaces')
    t.fill(q,term)
    matches=t.locator(results+' button').all_text_contents()
    assert matches and matches[0].startswith(first+' ·'),(term,matches)
    if enter:
        assert len(matches)==1,(term,matches)
        t.press(q,'Enter')
    else:
        t.locator(results+' button').first.click()
sources={
  "florida": [
    "https://www.flsenate.gov/Laws/Statutes/2026/61.13",
    "https://www.flsenate.gov/Laws/Statutes/2026/61.515",
    "https://www.flsenate.gov/Laws/Statutes/2026/61.516",
    "https://www.flsenate.gov/Laws/Statutes/2026/61.522",
    "https://www.flsenate.gov/Laws/Statutes/2026/44.102",
    "https://flcourts-media.flcourts.gov/content/download/2495059/opinion/Opinion_SC2026-1262.pdf",
    "https://www.flcourts.gov/content/download/685834/file_pdf/905a.pdf",
    "https://www.flcourts.gov/Services/family-courts/domestic-relations-court-resources/family-law-forms",
    "https://www.fljud13.org/portals/0/forms/pdfs/family/packet12.pdf",
    "https://www.fljud13.org/Resources/Administrative-Orders",
    "https://www.fljud13.org/Portals/0/AO/DOCS/S-2026-059.pdf",
    "https://www.fljud13.org/Portals/0/AO/DOCS/S-2026-060.pdf",
    "https://www.fljud13.org/Portals/0/AO/DOCS/S-2024-057.pdf",
    "https://www.fljud13.org/Court-Services/Court-Programs/Domestic-Relations-Case-Management-Unit",
    "https://hillsclerk.com/en/court-services/family-law"
  ],
  "california": [
    "https://lascpubstorage.blob.core.windows.net/cts-webgrouppublic/LIBSVCJES/CourtRules/Master/LascCourtRules_CH2.pdf",
    "https://lascpubstorage.blob.core.windows.net/cts-webgrouppublic/LIBSVCJES/CourtRules/Master/LascCourtRules_CH5.pdf",
    "https://www.lacourt.ca.gov/courthouse/info/familylaw/cha",
    "https://www.lacourt.org/newsmedia/uploads/1420257311622225-PN-07-31-2025-FamilyLawChangesattheChatsworthCourthouse.pdf",
    "https://www.lacourt.ca.gov/apps/court-communications/news-releases/superior-court-of-los-angeles-county-introduces-family-law-file-anywhere-program-to-expand-filing-access-for-self-represented-litigants-10-08-2026-2",
    "https://lascpubstorage.blob.core.windows.net/forms/Forms%20Comprehensive%20List/LASC%20FAM%20020.pdf",
    "https://selfhelp.courts.ca.gov/request-for-order/custody-visitation",
    "https://courts.ca.gov/cms/rules/index/five/rule5_92",
    "https://courts.ca.gov/cms/rules/index/five/rule5_210",
    "https://selfhelp.courts.ca.gov/jcc-form/FL-300",
    "https://selfhelp.courts.ca.gov/jcc-form/FL-311"
  ]
}
def register(code,folder):
    return [{'url':url} for url in sources[folder]]
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),args=['--host-resolver-rules=MAP * ~NOTFOUND'])
    t=b.new_page(offline=True,viewport={'width':1440,'height':1024})
    t.set_default_timeout(2000)
    errors=[]
    t.on('pageerror',lambda e:errors.append(str(e)))
    t.on('request',lambda r:errors.append(r.url) if r.url!=path.as_uri() else None)
    t.goto(path.as_uri())
    names=t.evaluate('Object.fromEntries(J.map(o=>[o.jurisdiction_id.slice(3),o.name]))')
    counties=t.evaluate('Object.fromEntries(C.map(o=>[o.court_id,o.county]))')
    sites=t.evaluate("Object.fromEntries([...document.querySelectorAll('#hotlist button')].slice(0,3).map(x=>[x.dataset.j,x.dataset.c]))")
    assert set(sites.values())=={pilot,*report['research']} and report['approved_filing_routes']==0
    assert len(counties)==36 and len(names)==56
    codes=t.locator('[data-map]').evaluate_all('gs=>gs.map(g=>g.dataset.map)')
    assert len(set(codes))==51 and len(codes)==51
    assert t.locator('#moreRoutes button').count()==7 and t.locator('form').count()==0
    assert not t.locator('#startOr').count()
    t.keyboard.press('Tab')
    assert t.evaluate("document.activeElement.classList.contains('skipmap')")
    t.keyboard.press('Enter')
    assert t.evaluate("document.activeElement.id==='findPlace'")
    t.click('#coverage summary')
    assert t.locator('#progressCards div').count()==4
    t.click('#coverage summary')
    # Actual pointer clicks, including the tight breakpoint where label hover once moved the map.
    clicks=0
    for width,height in [(1440,1024),(831,750),(375,740)]:
        t.set_viewport_size({'width':width,'height':height})
        t.evaluate('scrollTo(0,0)')
        for code in codes:
            pick(code)
            clicks+=1
            fits()
            if width==1440:
                t.locator('#picked button').last.click()
                scope('US-'+code,pilot if code=='OR' else None)
                home()
    print('Label clicks',clicks,'and 51 map-to-directory routes passed',flush=True)
    for n,code in enumerate(codes):
        pick(code,'Enter' if n%2 else 'Space')
    t.keyboard.press('Tab')
    assert t.evaluate("document.activeElement.closest('#picked')!==null")
    for code,name in names.items():
        search(code,name,True)
        if code=='OR':
            assert t.is_visible('#selectOregon') and t.locator('#selectOregon option').count()==37
            t.select_option('#selectOregon',pilot)
        scope('US-'+code,pilot if code=='OR' else None)
        home()
    for j in range(7):
        t.locator('#moreRoutes button').nth(j).click()
        assert 'Referral only' in t.inner_text('#intro') if j>=5 else 'Discovery only' in t.inner_text('#intro')
        assert not t.locator('#startOr').count()
        home()
    for cid,name in counties.items():
        search(name+' County, OR',name+' County',True)
        scope('US-OR',cid)
        home()
    print('Keyboard activation, 56 abbreviations, 7 other routes and 36 county names passed',flush=True)
    aliases={
      'US-OR':['Washington County OR','Washington County, Oregon','Washington OR','US-OR-41067-CIRCUIT'],
      'US-FL':['Hillsborough FL','Hillsborough, Florida','Hillsborough County FL','Hillsborough County Florida','13th District','Thirteenth Judicial Circuit','Tampa FL'],
      'US-CA':['Chatsworth CA','Chatsworth, California','Los Angeles, CA','Los Angeles County, CA','Chatsworth Courthouse','North Valley District'],
      'US-DC':['Washington D.C.','Washington DC','D.C.','Washington, District of Columbia']}
    titles={'US-OR':'Washington County','US-FL':'Hillsborough County','US-CA':'Chatsworth Courthouse','US-DC':'District of Columbia'}
    for state,terms in aliases.items():
        for term in terms:
            search(term,titles[state],True)
            scope(state,sites.get(state))
            assert t.inner_text('#title')==titles[state]
            search(term,titles[state],True,True)
            scope(state,sites.get(state))
            home()
    search('Washington','Washington')
    scope('US-WA')
    t.select_option('#state','US-OR')
    scope('US-OR','')
    assert not t.locator('#startOr').count()
    t.select_option('#district','20')
    scope('US-OR','')
    assert not t.locator('#startOr').count()
    t.select_option('#county',pilot)
    scope('US-OR',pilot)
    print('PASS WA to OR and district selection require an explicit county')
    search('OR','Oregon',True,True)
    assert t.is_visible('#selectOregon')
    t.select_option('#selectOregon',pilot)
    for cid in counties:
        t.select_option('#county',cid)
        scope('US-OR',cid)
    t.click('#reset')
    scope('US-OR',pilot)
    for idx in range(1,28):
        t.select_option('#district',str(idx))
        scope('US-OR',t.input_value('#county'))
        assert 'DISTRICT '+str(idx) in t.inner_text('#intro')
    home()
    print('Aliases across both search boxes',2*sum(map(len,aliases.values())),'and 27 Oregon districts passed',flush=True)
    for code in ['CA','FL','OR']:
        pick(code)
        t.locator('#picked button').first.click()
        scope('US-'+code,sites['US-'+code])
        home()
    records={'US-FL':register('FL','florida'),'US-CA':register('CA','california')}
    views=0
    for width in (320,375,390,470,580,581,790,791,830,831,1024,1440):
        t.set_viewport_size({'width':width,'height':640})
        fits()
        for state,cid in sites.items():
            t.click(f'#hotlist button[data-j="{state}"]')
            scope(state,cid)
            assert visible('#title') and visible('#toMap'),(state,width,t.locator('#title').bounding_box(),t.locator('#toMap').bounding_box())
            assert t.evaluate("document.activeElement.id==='title'")
            assert t.locator('#title').bounding_box()['y']>t.locator('#toMap').bounding_box()['y']+44
            assert t.inner_text('#title')==titles[state]
            for tab in t.locator('#sections button').all_text_contents():
                t.click('#sections button:text-is("'+tab+'")')
                scope(state,cid)
                fits()
                body=t.inner_text('#panel')+t.inner_text('#intro')
                if state!='US-OR':
                    assert 'Case deadlines are unknown.' in body and 'Oregon' not in body
                    assert ('Hillsborough' if state=='US-CA' else 'Chatsworth') not in body
                    if tab!='Directory':
                        assert t.locator('#panel article').count()==len(records[state])
                        assert set(t.locator('#panel a').evaluate_all('links=>links.map(l=>l.href)'))=={r['url'] for r in records[state]}
                views+=1
            home()
    t.click('#hotlist button[data-c="US-OR-41051-CIRCUIT"]')
    scope('US-OR','US-OR-41051-CIRCUIT')
    assert t.get_by_role('link',name='Family law help').get_attribute('href').endswith('/fl-help.aspx')
    home()
    # Synthetic privacy marker only. It must never appear in navigation, server requests or storage.
    marker='private-synthetic-8997'
    t.fill('#findPlace',marker)
    assert 'Try your state' in t.inner_text('#foundPlaces') and marker not in t.url
    t.click('#hotlist button[data-j="US-OR"]')
    assert not t.input_value('#findPlace')
    t.fill('#search',marker)
    t.click('#sections button:text-is("Sources")')
    t.fill('#filter',marker)
    home()
    assert not t.input_value('#search') and not t.input_value('#filter')
    assert t.evaluate('localStorage.length+sessionStorage.length')==0
    assert not t.context.cookies() and not errors,errors
    print('PASS',views,'priority tabs at 12 widths. Zero external requests, script errors or client storage entries.')
    t.close()
    t=b.new_page(is_mobile=True,has_touch=True,offline=True,viewport={'width':375,'height':740})
    t.on('pageerror',lambda e:errors.append(str(e)))
    t.on('request',lambda r:errors.append(r.url) if r.url!=path.as_uri() else None)
    t.goto(path.as_uri())
    for state,cid in sites.items():
        t.locator(f'[data-map="{state[3:]}"] text').tap()
        t.locator('#picked button').first.tap()
        scope(state,cid)
        assert t.inner_text('#title')==titles[state]
        assert visible('#title') and visible('#toMap')
        t.tap('#toMap')
        assert t.is_visible('#landing') and not errors
    print('PASS three simulated mobile touch round trips.')
    for key,region,cid in [('multnomah-or','US-OR','US-OR-41051-CIRCUIT'),('washington-or','US-OR',pilot),('hillsborough-fl','US-FL',sites['US-FL']),('chatsworth-ca','US-CA',sites['US-CA'])]:
        t.close()
        t=b.new_page(offline=True)
        t.goto(path.as_uri()+'#'+key)
        scope(region,cid)
    print('PASS direct links to all four priority entries.')
    b.close()
