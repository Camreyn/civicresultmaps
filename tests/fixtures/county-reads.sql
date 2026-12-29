-- In-memory benchmark ONLY. Small 2024 samples from local native staging, not
-- full state totals. AK deliberately has no county-equivalent row. HI tests
-- an untagged legacy code. Synthetic paging rows below are unrelated to totals.
insert into public_data_revisions (scope,revision,reason) values ('public',1,'local fixture');
create temporary table samples (state text, name text, code text, area text, tag text,
  harris int, trump int, other int, authority text, url text);
insert into samples values
  ('WI','Wisconsin','LA CROSSE','La Crosse County','county:55063',39008,32247,1006,
   'Wisconsin Elections Commission','https://elections.wi.gov/elections/election-results/2024/november-5-general-election'),
  ('HI','Hawaii','005','Kalawao County',null,15,3,0,
   'Hawaii Office of Elections','https://files.hawaii.gov/elections/files/results/2024/General/media.txt'),
  ('CT','Connecticut','CT-09110','Capitol Planning Region','county:09110',285161,181083,8313,
   'Connecticut Secretary of the State','https://portal.ct.gov/-/media/sots/electionservices/statementofvote_pdfs/2024_statement_of_vote.pdf?hash=27BE5012F5EF0B6BBF37B2A9242B54A2&rev=21871844f0be463886b823b12e6a442e'),
  ('AK','Alaska','AK-STATE','Alaska',null,140026,184458,13693,
   'Alaska Division of Elections','https://www.elections.alaska.gov/results/24GENR/ElectionSummaryReport.pdf');
insert into states (code,name,authority) select state,name,authority from samples;
insert into capability_flags(state_code,election_year,certified_results,map,review_graphs)
  select state,2024,true,true,true from samples;
insert into elections(year,office,election_date,label) values (2024,'president','2024-11-05','President');
insert into contests(state_code,election_id,office,title) select s.state,e.id,e.office,e.label from samples s cross join elections e;
insert into source_documents(slug,state_code,election_year,category,title,source_url,authority,timestamp_basis,confidence,status)
  select state||'-sample',state,2024,'Results','Presidential results sample',url,authority,'2024','Local fixture, partial state','loaded' from samples;
insert into result_rows(contest_id,state_code,jurisdiction_code,jurisdiction_name,jurisdiction_tag,level,candidate_name,party,votes,source_document_id)
  select c.id,s.state,s.code,s.area,s.tag,case when s.state='AK' then 'state' else 'county' end,v.candidate,v.party,v.votes,d.id
  from samples s join contests c on c.state_code=s.state join source_documents d on d.state_code=s.state
  cross join lateral (values ('Harris','D',s.harris),('Trump','R',s.trump),('Other','Other',s.other)) v(candidate,party,votes);

-- Retain the secondary-source caveat from data/wi-historical-presidential-baseline.csv.
insert into historical_result_rows(state_code,election_year,source_id,source_level,row_method,jurisdiction_code,jurisdiction_name,dem_votes,rep_votes,other_votes,total_votes,metrics)
  select 'WI',y,'historical-presidential-wikipedia-county','county','wikipediaCountyPresidentialTable','LA CROSSE','La Crosse County',d,r,o,d+r+o,
    jsonb_build_object('sourceUrl','https://en.wikipedia.org/wiki/'||y||'_United_States_presidential_election_in_Wisconsin')
  from (values (2012,36693,25751,1018),(2016,32406,26378,4890),(2020,37846,28684,1354)) h(y,d,r,o);

insert into turnout_rows(state_code,election_year,jurisdiction_code,jurisdiction_name,level,ballots_cast,denominator_note)
  select 'WI',2024,'test-'||i,'Synthetic unit '||i,'jurisdiction',1,'test only: no denominator' from generate_series(1,1001) i;
insert into review_rows(id,state_code,election_year,jurisdiction_code,jurisdiction_name,local_unit,level)
  select md5('test-'||i)::uuid,'WI',2024,'test-'||i,'Synthetic unit '||i,'unit '||i,'local' from generate_series(1,1001) i;
insert into equipment_rows(id,state_code,election_year,jurisdiction_code,jurisdiction_name,jurisdiction_tag,system_name)
  values (md5('fixture')::uuid,'WI',2024,'LA CROSSE','La Crosse County','county:55063','Synthetic equipment fixture');
