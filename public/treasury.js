const policy = null;
const batches = [];

const addressPattern = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const signaturePattern = /^[1-9A-HJ-NP-Za-km-z]{87,88}$/;
const $ = id => document.getElementById(id);

function appendLink(parent, label, kind, value){
  const link = document.createElement('a');
  link.href = 'https://explorer.solana.com/' + kind + '/' + encodeURIComponent(value);
  link.textContent = label;
  parent.append(link);
}

function renderPolicy(){
  const addresses = [
    ['LEAFUP mint', policy?.mint],
    ['Community rewards wallet', policy?.rewardsWallet],
    ['Buyback wallet', policy?.buybackWallet],
    ['Lock beneficiary', policy?.lockBeneficiary]
  ];
  const valid = addresses.every(([,value]) => addressPattern.test(value ?? '')) &&
    Number.isInteger(policy?.rewardsBps) && policy.rewardsBps > 0 && policy.rewardsBps < 10000 &&
    Number.isInteger(policy?.lockDays) && policy.lockDays > 0;
  if(!valid){
    $('treasury-status').textContent = 'Pending activation. The treasury policy has yet to be published.';
    $('rewards-policy').textContent = 'A portion of creator fees will fund community rewards.';
    $('locks-policy').textContent = 'A portion of creator fees will fund LEAFUP purchases and time locks.';
    return false;
  }
  $('treasury-status').textContent = 'Treasury policy published.';
  $('rewards-policy').textContent = (policy.rewardsBps/100) + '% of the planned allocation funds community rewards.';
  $('locks-policy').textContent = ((10000-policy.rewardsBps)/100) + '% funds buybacks with a ' + policy.lockDays + '-day lock policy.';
  for(const [label,address] of addresses){
    const item = document.createElement('li');
    appendLink(item,label,'address',address);
    $('treasury-addresses').append(item);
  }
  return true;
}

function renderBatches(){
  const container = $('treasury-records');
  for(const batch of batches){
    if(!signaturePattern.test(batch.feeClaim ?? ''))continue;
    const heading = document.createElement('h3');
    heading.textContent = batch.label;
    const list = document.createElement('ul');
    const proofs = [
      ['Creator fee claim','tx',batch.feeClaim],
      ['Community reward','tx',batch.reward],
      ['Buyback','tx',batch.buyback],
      ['Lock deposit','tx',batch.lock],
      ['Lock account','address',batch.lockAccount]
    ];
    for(const [label,kind,value] of proofs){
      if(!(kind==='tx'?signaturePattern:addressPattern).test(value ?? ''))continue;
      const item = document.createElement('li');
      appendLink(item,label,kind,value);
      list.append(item);
    }
    container.append(heading,list);
  }
  if(!container.children.length)container.textContent = 'No mainnet transaction records published.';
}

if(renderPolicy())renderBatches();
else $('treasury-records').textContent = 'No mainnet transaction records published.';
