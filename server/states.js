const INDIAN_STATES = [
  { code: '33', name: 'Tamil Nadu', aliases: ['tn', 'tamilnadu', 'tamil nadu', 'chennai', 'coimbatore', 'madurai', 'thoothukudi', 'tuticorin'] },
  { code: '29', name: 'Karnataka', aliases: ['ka', 'karnataka', 'bengaluru', 'bangalore', 'mysuru', 'mysore'] },
  { code: '32', name: 'Kerala', aliases: ['kl', 'kerala', 'kochi', 'cochin', 'trivandrum', 'thiruvananthapuram'] },
  { code: '37', name: 'Andhra Pradesh', aliases: ['ap', 'andhra', 'andhra pradesh', 'visakhapatnam', 'vijayawada'] },
  { code: '36', name: 'Telangana', aliases: ['ts', 'tg', 'telangana', 'hyderabad'] },
  { code: '27', name: 'Maharashtra', aliases: ['mh', 'maharashtra', 'mumbai', 'pune', 'nagpur'] },
  { code: '24', name: 'Gujarat', aliases: ['gj', 'gujarat', 'ahmedabad', 'surat', 'vadodara'] },
  { code: '07', name: 'Delhi', aliases: ['dl', 'delhi', 'new delhi'] },
  { code: '09', name: 'Uttar Pradesh', aliases: ['up', 'uttar pradesh', 'lucknow', 'noida', 'kanpur'] },
  { code: '19', name: 'West Bengal', aliases: ['wb', 'west bengal', 'kolkata'] },
  { code: '08', name: 'Rajasthan', aliases: ['rj', 'rajasthan', 'jaipur'] },
  { code: '23', name: 'Madhya Pradesh', aliases: ['mp', 'madhya pradesh', 'indore', 'bhopal'] },
  { code: '06', name: 'Haryana', aliases: ['hr', 'haryana', 'gurugram', 'gurgaon'] },
  { code: '03', name: 'Punjab', aliases: ['pb', 'punjab', 'ludhiana', 'chandigarh'] },
  { code: '21', name: 'Odisha', aliases: ['od', 'orissa', 'odisha', 'bhubaneswar'] },
  { code: '10', name: 'Bihar', aliases: ['br', 'bihar', 'patna'] },
  { code: '18', name: 'Assam', aliases: ['as', 'assam', 'guwahati'] },
  { code: '34', name: 'Puducherry', aliases: ['py', 'puducherry', 'pondicherry'] },
  { code: '30', name: 'Goa', aliases: ['ga', 'goa'] },
];

function findStateByCode(code) {
  return INDIAN_STATES.find((s) => s.code === String(code)) || null;
}

function detectIndianState(text) {
  const lower = String(text || '').toLowerCase();
  for (const st of INDIAN_STATES) {
    for (const alias of st.aliases) {
      if (alias.length <= 2) continue; // skip 2-letter abbreviations in free speech to avoid false hits
      const re = new RegExp(`\\b${alias.replace(/\s+/g, '\\s+')}\\b`, 'i');
      if (re.test(lower)) {
        return { code: st.code, name: st.name };
      }
    }
  }
  return null;
}

module.exports = { INDIAN_STATES, findStateByCode, detectIndianState };
