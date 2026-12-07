import { WALLET_ICON } from './wallet-icon'

// Runs inside every page of the in-app browser. It registers "Mintseer" as a Wallet Standard wallet, so any
// Solana dApp (pump.fun, Jupiter, Raydium and others) lists it next to the wallets it knows. Every request is
// passed to the app, which asks the user's own wallet app (Seed Vault on Seeker, Phantom, Solflare and others)
// through Mobile Wallet Adapter. The page never sees a key; the wallet app shows every request before it signs.
//
// The token ties messages to this script, so a frame inside the page cannot pretend to be it.
export function walletBridgeScript(token: string): string {
  return `(function(){
if (window.__mintseerWallet) return;
var TOKEN = ${JSON.stringify(token)};
// Private copies, taken before the page's own scripts run, so a page cannot read the token by replacing them.
var stringify = JSON.stringify, bridge = window.ReactNativeWebView;
var CHAINS = ['solana:mainnet','solana:devnet','solana:testnet'];
var FEATURES = ['solana:signAndSendTransaction','solana:signTransaction','solana:signMessage'];
var pending = {}, seq = 0, listeners = {}, accounts = [];
function toBytes(b64){var s=atob(b64),out=new Uint8Array(s.length);for(var i=0;i<s.length;i++)out[i]=s.charCodeAt(i);return out}
function toB64(bytes){var u=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes),s='';for(var i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s)}
function call(method, params){
  return new Promise(function(resolve, reject){
    var id = ++seq;
    pending[id] = {resolve: resolve, reject: reject};
    try { (bridge || window.ReactNativeWebView).postMessage(stringify({type:'mintseer-wallet', token:TOKEN, id:id, method:method, params:params||{}})) }
    catch (e) { delete pending[id]; reject(e) }
  });
}
function emit(){var list=(listeners.change||[]).slice();for(var i=0;i<list.length;i++){try{list[i]({accounts:wallet.accounts})}catch(e){}}}
function setAccounts(list){
  accounts = (list||[]).map(function(a){return Object.freeze({address:a.address, publicKey:toBytes(a.publicKey), chains:CHAINS, features:FEATURES, label:a.label||undefined})});
  emit();
}
function inputsOf(args){return Array.prototype.slice.call(args)}
var wallet = {
  version: '1.0.0',
  name: 'Mintseer',
  icon: ${JSON.stringify(WALLET_ICON)},
  chains: CHAINS,
  get accounts(){return accounts.slice()},
  features: {
    'standard:connect': {version:'1.0.0', connect: function(input){
      return call('connect', {silent: !!(input && input.silent)}).then(function(r){setAccounts(r.accounts);return {accounts: wallet.accounts}});
    }},
    'standard:disconnect': {version:'1.0.0', disconnect: function(){
      accounts = []; emit(); return call('disconnect').then(function(){});
    }},
    'standard:events': {version:'1.0.0', on: function(event, listener){
      (listeners[event] = listeners[event] || []).push(listener);
      return function(){listeners[event] = (listeners[event]||[]).filter(function(l){return l !== listener})};
    }},
    'solana:signTransaction': {version:'1.0.0', supportedTransactionVersions:['legacy',0], signTransaction: function(){
      var inputs = inputsOf(arguments);
      return call('signTransaction', {chain: inputs[0] && inputs[0].chain, transactions: inputs.map(function(i){return toB64(i.transaction)})})
        .then(function(r){return r.transactions.map(function(t){return {signedTransaction: toBytes(t)}})});
    }},
    'solana:signAndSendTransaction': {version:'1.0.0', supportedTransactionVersions:['legacy',0], signAndSendTransaction: function(){
      var inputs = inputsOf(arguments);
      return call('signAndSendTransaction', {chain: inputs[0] && inputs[0].chain, options: inputs[0] && inputs[0].options || {}, transactions: inputs.map(function(i){return toB64(i.transaction)})})
        .then(function(r){return r.signatures.map(function(s){return {signature: toBytes(s)}})});
    }},
    'solana:signMessage': {version:'1.0.0', signMessage: function(){
      var inputs = inputsOf(arguments);
      return call('signMessage', {messages: inputs.map(function(i){return toB64(i.message)})})
        .then(function(r){return r.signatures.map(function(s, n){return {signedMessage: inputs[n].message, signature: toBytes(s)}})});
    }}
  }
};
Object.defineProperty(window, '__mintseerWallet', {value: wallet});
Object.defineProperty(window, '__mintseerWalletReply', {value: function(token, id, ok, result){
  if (token !== TOKEN) return;
  var p = pending[id]; if (!p) return; delete pending[id];
  if (ok) p.resolve(result);
  else { var err = new Error((result && result.message) || 'The request was rejected.'); err.code = (result && result.code) || 4001; p.reject(err) }
}});
Object.defineProperty(window, '__mintseerWalletAccounts', {value: function(token, list){if (token === TOKEN) setAccounts(list)}});
var announced = false;
function register(api){try{api.register(wallet)}catch(e){return}
  // Tells the app once that this page has a wallet list, so it can point the user to Mintseer.
  if (!announced) { announced = true; try { (bridge || window.ReactNativeWebView).postMessage(stringify({type:'mintseer-wallet-ready', token:TOKEN})) } catch (e) {} }}
try { window.addEventListener('wallet-standard:app-ready', function(e){register(e.detail)}) } catch (e) {}
try { window.dispatchEvent(new CustomEvent('wallet-standard:register-wallet', {detail: register})) } catch (e) {}
})();true;`
}

// A fresh secret for each page, shared only with the script injected into that page.
export function newBridgeToken(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}
