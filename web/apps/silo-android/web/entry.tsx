// Android app entry: the same SiloWorkspace the web wallet renders at https://silo.trading/app, mounted from the bundle.
import {createRoot} from 'react-dom/client';
import {SiloWorkspace} from '@/components/silo-workspace';
import config from 'silo-mobile-config';
import '@/app/globals.css';
import '@/app/brand.css';
import '@/app/genesis.css';
import '@/app/claim-wallet.css';
import '@/app/token-tape.css';
import '@/app/theme.css';
import '@/app/themes.css';
import '@/app/premium.css';
import '@/app/token-market.css';
import '@/app/token-discovery.css';
import '@/app/product-workspace.css';
import '@/app/grain-system.css';
import '@/app/token-page.css';
import '@/app/wallet-ux.css';
import '@/app/wallet-picker.css';
import '@/app/readability.css';
import '@/app/profile.css';
import '@/app/rewards-calculator.css';
import '@/app/price-tab.css';
import '@/app/grains.css';
import '@/app/scan/exposure.css';
import '@/app/app/silo.css';
import '@/app/app/silo-mask.css';
import '@/app/app/silo-grainy.css';
const container=document.getElementById('root');
if(!container)throw Error('Missing root');
// The profile's frozen props: config.json (prod, capture-config.mjs, checked against the live page by preflight-funded-test.mjs)
// or config.test.json (test networks, capture-test-config.mjs). build.mjs picks one and refuses a mismatched profile.
const p=config.props as unknown as import('react').ComponentProps<typeof SiloWorkspace>;
createRoot(container).render(<SiloWorkspace paymentAuthority={p.paymentAuthority} accountNewWalletEnabled={p.accountNewWalletEnabled} accountEnabled={p.accountEnabled} configuration={{...p.configuration,beta:p.configuration.beta?{...p.configuration.beta,frozen:true}:p.configuration.beta}} launchpad={p.launchpad} evmChains={p.evmChains} previewEnabled={p.previewEnabled}/>);
