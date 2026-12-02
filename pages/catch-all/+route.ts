// V131：catch-all——首页与工厂详情以外的所有 URL（买家区 /buyer、/dashboard、订单、
// 后台 /admin、/qc/:token、登录页，以及 /radar、/factories、/calculator、/verify 等待扩展公开页）
// 保持纯 CSR，行为与 V131 之前的 SPA 完全一致。
export default "/*";
