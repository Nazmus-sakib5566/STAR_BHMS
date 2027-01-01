-- Writes the business data of the Oracle version to oracle-data.txt, for scripts/import-oracle.js. Only reads.
--   sqlplus bh@orclpdb72 @scripts/oracle-export.sql
-- Users are left out: their passwords are not copied; make them on the User Management page.
set pages 0 lines 32767 long 100000 longchunksize 32767 feedback off trimspool on heading off define off termout off
set transaction read only;
spool oracle-data.txt
select 'BUYER_INFORMATION' || chr(9) || json_object(t.* returning varchar2(32000)) from BUYER_INFORMATION t;
select 'PRODUCTS' || chr(9) || json_object(t.* returning varchar2(32000)) from PRODUCTS t;
select 'SUPPLIER' || chr(9) || json_object(t.* returning varchar2(32000)) from SUPPLIER t;
select 'FACTORY' || chr(9) || json_object(t.* returning varchar2(32000)) from FACTORY t;
select 'REQUIREMENT_MASTER' || chr(9) || json_object(t.* returning varchar2(32000)) from REQUIREMENT_MASTER t;
select 'REQUIREMENT_DETAILS' || chr(9) || json_object(t.* returning varchar2(32000)) from REQUIREMENT_DETAILS t;
select 'TECH_PACK' || chr(9) || json_object(t.* returning varchar2(32000)) from TECH_PACK t;
select 'TECH_PACK_SPEC' || chr(9) || json_object(t.* returning varchar2(32000)) from TECH_PACK_SPEC t;
select 'TECH_PACK_REVISION' || chr(9) || json_object(t.* returning varchar2(32000)) from TECH_PACK_REVISION t;
select 'FEBRIC_DETAILS' || chr(9) || json_object(t.* returning varchar2(32000)) from FEBRIC_DETAILS t;
select 'ACCESSORIES_DETAILS' || chr(9) || json_object(t.* returning varchar2(32000)) from ACCESSORIES_DETAILS t;
select 'INQURIES' || chr(9) || json_object(t.* returning varchar2(32000)) from INQURIES t;
select 'QUOTATION_MASTER' || chr(9) || json_object(t.* returning varchar2(32000)) from QUOTATION_MASTER t;
select 'QUOTATION_DETAILS' || chr(9) || json_object(t.* returning varchar2(32000)) from QUOTATION_DETAILS t;
select 'SAMPLE_MASTER' || chr(9) || json_object(t.* returning varchar2(32000)) from SAMPLE_MASTER t;
select 'SAMPLE_DETAILS' || chr(9) || json_object(t.* returning varchar2(32000)) from SAMPLE_DETAILS t;
select 'PURCHASE_ORDER' || chr(9) || json_object(t.* returning varchar2(32000)) from PURCHASE_ORDER t;
select 'PURCHASE_ORDER_DETAILS' || chr(9) || json_object(t.* returning varchar2(32000)) from PURCHASE_ORDER_DETAILS t;
select 'PO_TNA' || chr(9) || json_object(t.* returning varchar2(32000)) from PO_TNA t;
select 'QC_INSPECTION' || chr(9) || json_object(t.* returning varchar2(32000)) from QC_INSPECTION t;
select 'SHIPMENT' || chr(9) || json_object(t.* returning varchar2(32000)) from SHIPMENT t;
select 'PAYMENT_MASTER' || chr(9) || json_object(t.* returning varchar2(32000)) from PAYMENT_MASTER t;
select 'PAYMENT_DETAILS' || chr(9) || json_object(t.* returning varchar2(32000)) from PAYMENT_DETAILS t;
spool off
exit
